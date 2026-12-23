# artery-sail (Blood port)

A Blood 0.0.19 port of the pure configuration, compose, port, proxy, dotenv and
stack-information core of Adonis Sail (`@adonisjs/sail`).

## Source

- TypeScript package: `/home/dudousxd/personal/oss/adonis/adonis-sail/packages/core`
  (`src/`, `test/`).
- Blood package files:
  - `package.blood` — package `artery.sail` (`version: "0.1.0"`).
  - `sail.blood` — implementation (`namespace artery.sail`).
  - `sail_tests.blood` — sibling tests (29 tests).
  - `README.md` — this file.

## What is ported

- **Service catalog** — `ServiceName` (postgres, mysql, redis, mailpit,
  rustfs, seaweedfs, garage, minio), service
  definitions (default image, ports, command, environment, configs, volumes,
  healthcheck, bootstrap, dependency detection names), object-storage backend
  selection and `exclude` handling.
- **Images** — per-service image overrides, official Postgres major parsing,
  pgvector detection and image selection, `resolve_service_images`.
- **Ports** — deterministic worktree port offset based on SHA-1 over the
  worktree slug, base/container port maps, offset resolution, collision
  avoidance (`allocate_free_port`, `resolve_host_ports_avoiding`),
  `resolve_port_from_files`.
- **Config** — `SailConfig` / `ConfigPatch` / `ConfigParse`, `package.json`
  `sail` key parsing, standalone `sail.json` parsing (invalid JSON produces an
  empty config with no problems, matching `readSailConfig`), config patching
  (`update_sail_config_content`, preserving unrelated content and returning the
  input unchanged for a no-op patch), JSON pretty-printing and merge rules.
- **Dotenv** — dotenv key detection, `.env` upsert, encrypted-env warning,
  `.gitignore` entry insertion, `# sail:start`/`# sail:end` managed env block
  rendering and upserting, candidate env-file resolution and port extraction.
- **Compose** — service image selection, generated compose YAML for any
  service set, existing-compose service/image inspection, compose merge
  (preserving user content and reporting added services), app+services compose
  generation with environment, volumes and network settings, and per-service
  app environment (S3 env naming, renaming, `forcePathStyle`, required-empty
  key handling, dashboards).
- **Context & detection** — project-name sanitizing, sandbox/worktree context
  (`SailContext`, `Worktree`), service detection from dependencies, stack info
  building and formatting (`format_stack_info`, `format_app_env`).
- **Proxy** — proxy paths and cert paths, route config paths, host-network and
  platform rules, domain suffixes and hostname resolution from files, proxy
  compose file, Traefik host rules, route config (`RouteFlags { tls,
  host_network }`), TLS config, hostname normalization, `ProxyState`
  (routes, certs, upsert/remove/lookup, domain check, project listing, route
  and TLS config rendering) and proxy context/resolver support.

## Public API (highlights)

### Catalog and images

```blood
pub const PORT_RANGE: u64 = 1000
pub const DEFAULT_APP_PORT: u64 = 3333

@derive(Copy, Eq, Show)
pub enum ServiceName { Postgres, Mysql, Redis, Mailpit, Rustfs, Seaweedfs, Garage, Minio }

pub struct ServiceDef { name, summary, image, ports, command, environment, configs, volumes, healthcheck, bootstrap, detected_by }
pub struct PortDef { env_var, base_port, container_port, label }
pub struct HealthcheckDef { test_cmd, interval, timeout, retries }

pub fn service_def(name: ServiceName) -> ServiceDef
pub fn parse_service_name(value: str) -> Option<ServiceName>
pub fn service_image(name: ServiceName) -> str
pub fn official_postgres_major(image: str) -> Option<str>
pub fn pgvector_image_for(major: str) -> str
pub fn resolve_service_images(config_images: Vec<ImageOverride>, pgvector: bool) -> Vec<ImageOverride>
```

### Ports

```blood
pub fn sha1_hex(message: str) -> str
pub fn compute_worktree_port_offset(worktree_name: str) -> u64
pub fn resolve_host_ports(ports: Vec<PortDef>, offset: u64) -> Map<str, u64>
pub fn resolve_container_ports(ports: Vec<PortDef>) -> Map<str, u64>
pub fn allocate_free_port(preferred: u64, occupied: Vec<u64>) -> u64
pub fn resolve_host_ports_avoiding(ports: Vec<PortDef>, offset: u64, occupied: Vec<u64>) -> Map<str, u64>
pub fn resolve_port_from_files(files: Vec<(str, str)>, node_env: Option<str>, worktree_name: Option<str>, explicit_port: Option<u64>) -> ResolvedPort
```

### Config

```blood
pub struct SailConfig { object_storage: ServiceName = ServiceName.Rustfs, exclude: Vec<str> = [], images: Vec<ImageOverride> = [] }
pub struct ConfigPatch { object_storage: Option<ServiceName> = .None, exclude: Vec<str> = [], images: Vec<ImageOverride> = [] }
pub struct ConfigParse { config: SailConfig, problems: Vec<str> }

pub fn merge_sail_config(base: SailConfig, patch: ConfigPatch) -> SailConfig
pub fn parse_sail_config_value(raw: std.json.Value) -> ConfigParse
pub fn parse_package_sail(package_json: str) -> ConfigParse
pub fn parse_sail_config_json(sail_json: Option<str>) -> ConfigParse
pub fn update_sail_config_content(content: str, patch: ConfigPatch) -> str fails { std.json.Bad }
```

### Dotenv, compose and stack info

```blood
pub fn upsert_dotenv_keys(existing: Option<str>, values: Vec<(str, str)>) -> str
pub fn ensure_gitignore_entry(existing: Option<str>, entry: str) -> GitignoreResult
pub fn build_sail_env_block(app_env: Vec<(str, str)>) -> str
pub fn upsert_sail_env_block(existing: Option<str>, block: str) -> str
pub fn parse_dotenv_port(content: str) -> Option<u64>

pub struct ComposeOptions { images: Vec<ImageOverride> = [] }
pub fn generate_compose_file(services: Vec<ServiceName>, options: ComposeOptions) -> str
pub fn merge_compose_file(existing_content: str, services: Vec<ServiceName>, options: ComposeOptions) -> MergeComposeResult

pub struct AppComposeOptions { images, app_image, app_command, app_port_env, app_base_port, app_container_port, app_environment, app_volumes, networks }
pub fn generate_app_compose_file(services: Vec<ServiceName>, options: AppComposeOptions) -> str
pub fn service_app_env(name: ServiceName, ports: Map<str, u64>, options: AppEnvOptions) -> Vec<(str, str)>

pub fn sanitize_project_name(value: str) -> str
pub fn build_sail_context(app_root_path: str, app_name: str, worktree: Option<Worktree>) -> SailContext
pub fn detect_services_from_dependencies(dependencies: Vec<str>, object_storage: ServiceName) -> Vec<ServiceName>
pub fn build_stack_info(context: SailContext, services: Vec<ServiceName>, options: AppEnvOptions) -> SailStackInfo
pub fn format_stack_info(info: SailStackInfo) -> str
pub fn format_app_env(info: SailStackInfo) -> str
```

### Proxy

```blood
@derive(Copy)
pub struct RouteFlags { pub tls: bool = false, pub host_network: bool = false }

pub fn proxy_paths(home: str) -> ProxyPaths
pub fn cert_paths(certs_dir: str, project_name: str) -> CertPaths
pub fn hostnames_for(project_name: str, suffixes: Vec<str>) -> Vec<str>
pub fn normalize_hostname(value: str) -> Option<str>
pub fn resolve_domain_hostnames_from_files(files: Vec<(str, str)>, node_env: Option<str>, project_name: str) -> Vec<str>
pub fn generate_proxy_compose_file(host_network: bool) -> str
pub fn build_route_config(project_name: str, hostnames: Vec<str>, target_port: u64, flags: RouteFlags) -> str
pub fn build_tls_config(certs: Vec<CertPaths>) -> str

pub struct ProxyState { routes: Vec<ProxyRoute>, certs: Vec<CertPaths> }
pub fn ProxyState.new() -> ProxyState
pub fn ProxyState.upsert_route(mut s: ProxyState, route: ProxyRoute)
pub fn ProxyState.remove_route(mut s: ProxyState, project_name: str) -> bool
pub fn ProxyState.route(s: ProxyState, project_name: str) -> Option<ProxyRoute>
pub fn ProxyState.list_projects(s: ProxyState) -> Vec<str>
pub fn ProxyState.add_cert(mut s: ProxyState, project_name: str)
pub fn ProxyState.route_config(s: ProxyState, project_name: str, host_network: bool) -> Option<str>
pub fn ProxyState.tls_config(s: ProxyState) -> str
```

## Deliberate omissions

This package is the pure core only. The following Sail features require side
effects and are intentionally not implemented:

- Shelling out to Docker / Compose (`docker compose up/down`, `sail serve`,
  container status, exec, logs) and database shells (`sail db`, psql/redis
  clients).
- Certificate generation / `mkcert` integration and trust-store changes.
- Tunnel sharing (`sail share`, cloudflared process management).
- Process and daemon management for the proxy, including starting/stopping
  Traefik and writing files to disk.
- Application scanning / AST extraction (`app_scan` detection of routes,
  models and other app metadata).
- Any CLI commands, flags parsing, interactive prompts or console UI.

Everything is in-memory and deterministic: file contents are passed in as
strings and returned as strings.

## Events

Published with lib `sail` through the `Events` service of `artery.diagnostics`.
`generate_compose_file`, `generate_app_compose_file`, `resolve_host_ports`,
`resolve_host_ports_avoiding`, `allocate_free_port` and
`resolve_port_from_files` declare `needs { artery.diagnostics.Events }`.

| Event | When | Fields |
| --- | --- | --- |
| `compose_generated` | A compose file was generated | `services`, `app` (whether it has an app service) |
| `port_resolved` | A host port was assigned | `port`, `preferred`, `collided`, `env_var` (absent for `allocate_free_port`) |

Images, commands and environment values are never published. `collided` says the
preferred port was in the occupied list; only `resolve_host_ports_avoiding` and
`allocate_free_port` check one. `build_stack_info` describes a stack without
assigning ports, so it publishes nothing. `config_merged` from the catalog is
not published: nothing here merges environment files into the environment.

## Tests

From the repository root, with Blood on `PATH`:

```bash
export PATH="$HOME/.blood/bin:$PATH"
blood test packages/artery-sail
blood test packages/artery-sail --engine vm
blood lint packages/artery-sail
```

The native test lane links under the system temp directory; if `/tmp` is
tight, set `TMPDIR` to a directory on a larger filesystem. The VM lane has no
native linker dependency.
