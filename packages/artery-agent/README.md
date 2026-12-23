# artery.agent

Blood port of the pure, synchronous core of the AdonisJS Agora agent package
(`agora-agent/packages/adonis/src`).

Source: `/home/dudousxd/personal/oss/adonis/adonis-agent/packages/adonis/src`
(`types.ts`, `agent-loop.ts`, `confirm-token.ts`, `action-proposal-*.ts`,
`guardrails/*`).

Everything is deterministic and side-effect free: time is an explicit
`now_ms: u64` / `started_at_ms`, tool execution is an injected
`(ToolRequest) -> Result<str, str>` callback, and the model is a trait
(`ModelProvider`) with a `ScriptedModel` test double built in.

## Files

| File | Contents |
| --- | --- |
| `types.blood` | `AgentError`, `Role`, `Message`, `ToolCall`, `ToolResult`, `Conversation`, `RunStatus`, `RunMetrics`, JSON helpers |
| `schema.blood` | `Schema` JSON-Schema subset + `validate_schema` / `validate_args` |
| `registry.blood` | `ToolKind`, `ToolDef`, `ToolRequest`, `ToolRegistry` and invocation helpers |
| `history.blood` | `HistoryWindow`, dangling-call repair, tool-call settlement |
| `structured.blood` | JSON extraction, repair instruction, default structured-output prompt |
| `governance.blood` | budgets/policy, confirmation subjects/tokens, proposal book, outcomes |
| `runner.blood` | `ModelProvider`, `ModelRequest`/`ModelTurn`, `ScriptedModel`, `LoopConfig`, `run_agent` |
| `guardrails.blood` | injection/tool-poisoning/PII/secret/keyword detectors, vault, redaction, rule scan |
| `*_tests.blood` | 77 sibling tests covering every module and the full loop |

## Public API

### Messages and tools (`types.blood`, `registry.blood`, `schema.blood`)

```blood
AgentError: NotFound | DuplicateTool | Disabled | Forbidden | InvalidInput | InvalidArgs |
            MaxStepsExceeded | BudgetExceeded | ProposalNotApproved | ProposalState |
            ProposalExpired | InvalidToken | StructuredOutput | Model | EmptySecret
error_message(AgentError) -> str

Role: System | User | Assistant | Tool
MessageUsage.new(input_tokens: u64, output_tokens: u64) -> MessageUsage
ToolCall.new(id: str, name: str, arguments: str) -> ToolCall
ToolResult.ok(tool_call_id: str, name: str, output: str) -> ToolResult
ToolResult.failed(tool_call_id: str, name: str, error: str) -> ToolResult
Message.system/user/assistant(content: str) -> Message
Message.assistant_with_calls(content: str, calls: Vec<ToolCall>) -> Message
Message.tool_result(tool_call_id: str, name: str, output: str) -> Message
Conversation.new() -> Conversation
Conversation.push/user/assistant/system/tool_result(...)
Conversation.len/is_empty/last(...)
RunStatus: Completed | AwaitingConfirmation
RunMetrics { steps, model_calls, tool_calls, tool_errors, denied_calls,
             confirmations_requested, input_tokens, output_tokens, elapsed_ms }

Schema.any() / object() / string() / number() / integer() / boolean() / null()
Schema.array(item: Schema) -> Schema
Schema.with_properties(s, properties: Map<str, Schema>, required: Vec<str>) -> Schema
Schema.closed_object(properties: Map<str, Schema>, required: Vec<str>) -> Schema
Schema.with_enum(s, values: Vec<str>) -> Schema
Schema.with_description(s, description: str) -> Schema
Schema.with_bounds(s, minimum: f64, maximum: f64) -> Schema
Schema.with_length(s, min_length: u64, max_length: u64) -> Schema
validate_schema(schema: Schema, value: std.json.Value) -> Vec<ValidationIssue>
validate_args(schema: Schema, args: str) -> Result<std.json.Value, Vec<ValidationIssue>>
issues_summary(issues: Vec<ValidationIssue>) -> str

ToolKind: Read | Action
ToolDef.read(name: str, description: str, input: Schema) -> ToolDef
ToolDef.action(name: str, description: str, input: Schema) -> ToolDef
ToolDef.with_roles(t, roles: Vec<str>) / with_enabled(t, enabled: bool)
ToolDef.with_confirm(t, confirm: bool) -> ToolDef
ToolRegistry.new() -> ToolRegistry
ToolRegistry.register(mut r, def: ToolDef) -> () fails { AgentError }
ToolRegistry.unregister(mut r, name: str) -> bool
ToolRegistry.has/get/len/all/definitions(...)
ToolRegistry.call(this, name: str, args: str, exec: (ToolRequest) -> Result<str, str>) -> Result<str, str>
ToolRegistry.call_result(this, call: ToolCall, exec) -> ToolResult
ToolRegistry.invoke(this, name: str, args: str, exec) -> ToolResult
normalize_tool_output(output: str) -> str
```

### History and structured output (`history.blood`, `structured.blood`)

```blood
estimate_message_tokens(message: Message) -> u64
HistoryWindow { max_messages: u64 = 40, max_tokens: u64 = 0, keep_system: bool = true }
HistoryWindow.select(w: HistoryWindow, messages: Vec<Message>) -> HistorySelection
ToolCallStatus: Executed | AutoExecuted | Failed | Rejected | Expired
ToolCallOutcome.new(call_id: str, status: ToolCallStatus) -> ToolCallOutcome
dangling_tool_call_ids(messages: Vec<Message>) -> Vec<str>
settle_dangling_tool_calls(messages: Vec<Message>, outcomes: Vec<ToolCallOutcome>) -> Vec<Message>
UNFINISHED_TOOL_CALL / DECLINED_TOOL_CALL / EXPIRED_TOOL_CALL : str

DEFAULT_STRUCTURED_OUTPUT_INSTRUCTION : str
StructuredOutputFailure { issues, text, attempts }
extract_json(text: str) -> Option<std.json.Value>
repair_instruction(instruction: str, issues: Vec<ValidationIssue>) -> str
```

### Governance (`governance.blood`)

```blood
Budget { max_steps = 8, max_tool_calls = 0, max_tokens = 0 }
Budget.new() / with_max_steps / with_max_tool_calls / with_max_tokens

Policy { budgets, allow_tools, deny_tools, require_confirmation,
         default_roles, empty_roles_allow = true }
Policy.new() / with_budgets / with_allow_tools / with_deny_tools
Policy.with_require_confirmation / with_default_roles / with_empty_roles_allow
Policy.allows_tool(this, def: ToolDef, actor_roles: Vec<str>) -> bool
Policy.allows / needs_confirmation / visible_tools(...)

canonical_json(value: std.json.Value) -> str
ConfirmSubject { tool, actor_id, tenant_ref, args }
ConfirmSubject.new(tool: str, actor_id: str, tenant_ref: str, args: std.json.Value) -> ConfirmSubject
ConfirmSubject.from_args_text(tool: str, actor: ConfirmActor, args_json: str) -> ConfirmSubject fails { AgentError }
ConfirmActor.new(actor_id: str, tenant_ref: str) -> ConfirmActor
sign_confirm_token(subject: ConfirmSubject, secret: str, expires_at: u64) -> str fails { AgentError }
verify_confirm_token(token: str, subject: ConfirmSubject, secret: str, now_ms: u64) -> bool
confirm_token_expiry(token: str) -> Option<u64>
hash_confirm_token(token: str) -> str
ConfirmTokenStore.new() / claim / release / purge_expired / len / contains

ProposalReceipt.new(proposal_id: str) -> ProposalReceipt
action_proposal_receipt(proposal_id: str) -> ProposalReceipt
ProposalStatus: Pending | Approved | Rejected | Expired | Executed | Failed
proposal_status_text(status: ProposalStatus) -> str
Outcome { proposal_id, tool_name, decision, execution_status, result, error }
Proposal { id, tool_name, actor_ref, tenant_ref, arguments, status, created_at,
           expires_at, decided_at, decided_by, reason, completed_at, outcome }
outcome_text(outcome: Outcome) -> str
ProposalBook.new() / len / get / receipt / outcome
ProposalBook.create(mut this, subject: ConfirmSubject, now_ms: u64, ttl_ms: u64) -> Proposal
ConfirmProof.new(token: str, secret: str) -> ConfirmProof
ProposalBook.approve(mut this, id: str, actor: str, proof: ConfirmProof, now_ms: u64) -> Proposal fails { AgentError }
ProposalBook.reject(mut this, id: str, actor: str, reason: str, now_ms: u64) -> Proposal fails { AgentError }
ProposalBook.execute(mut this, id: str, registry: ToolRegistry,
                     exec: (ToolRequest) -> Result<str, str>, now_ms: u64) -> Outcome fails { AgentError }
```

### Agent loop (`runner.blood`)

```blood
ModelRequest { system, messages, tools, purpose, output_schema, ... }
ModelRequest.chat(system: str, messages: Vec<Message>, tools: Vec<ToolDef>) -> ModelRequest
ModelRequest.structured(system: str, messages: Vec<Message>, schema: Schema) -> ModelRequest
ModelTurn.new(text: str) -> ModelTurn
ModelTurn.with_usage(t, input_tokens: u64, output_tokens: u64) -> ModelTurn
ModelTurn.with_calls(t, calls: Vec<ToolCall>) -> ModelTurn
ModelTurn.with_structured(t, value: std.json.Value) -> ModelTurn

pub trait ModelProvider {
    fn complete(mut model: Self, request: ModelRequest) -> ModelTurn fails { AgentError }
}
ScriptedModel.new(turns: Vec<ModelTurn>) -> ScriptedModel
ScriptedModel.push / requests / remaining(...)

LoopConfig { system, structured_output, structured_repairs = 1, started_at_ms,
             actor_id, tenant_ref, run_id, confirm_ttl_ms, actor_roles,
             from_transcript, transcript }
LoopConfig.new() / with_system / with_structured_output / with_structured_repairs
AgentRunResult { status, text, messages, metrics, structured, proposal_id, receipts }
restatement_messages(messages: Vec<Message>, answer: str, from_transcript: bool) -> Vec<Message>
SKIPPED_FOR_CONFIRMATION : str

run_agent<M: ModelProvider>(
    mut model: M,
    registry: ToolRegistry,
    exec: (ToolRequest) -> Result<str, str>,
    mut proposals: ProposalBook,
    user_text: str,
    config: LoopConfig,
    policy: Policy,
    now_ms: u64,
) -> AgentRunResult fails { AgentError }
```

### Guardrails (`guardrails.blood`)

```blood
GuardrailStage: LlmRequest | LlmResponse | ToolArgs | ToolResult | ToolDescription
GuardrailAction: Allow | Log | Redact | Approve | Block
SegmentSource: System | User | Assistant | Tool
GuardrailDetector: Pii | Secrets | Injection | ToolPoisoning | Keywords

Finding { detector, category, start, end, score, value, spanned, replacement, ... }
Segment.new(text: str) -> Segment
Segment.with_source(s, source: SegmentSource) -> Segment
Segment.with_fresh(s, fresh: bool) -> Segment
GuardrailMatch { sources: Vec<SegmentSource>, tools: Vec<str> }
DetectorSpec.injection(threshold: u64) / tool_poisoning(threshold: u64)
DetectorSpec.pii() / pii_types(types: Vec<str>)
DetectorSpec.secrets() / secrets_types(types: Vec<str>)
DetectorSpec.keywords(words: Vec<str>, label: str) -> DetectorSpec
GuardrailRule.new(id: str, action: GuardrailAction, stages: Vec<GuardrailStage>, detectors: Vec<DetectorSpec>) -> GuardrailRule
GuardrailRule.with_name / with_priority / with_message / with_scope / with_restore / with_enabled
ScanContext.new(stage: GuardrailStage) -> ScanContext
ScanContext.for_tool(stage: GuardrailStage, tool: str) -> ScanContext
ScanResult { action, changed, redactions, segments, hits, decisive, vault, ... }
GuardHit { rule_id, rule_name, action, detector, category, score, count, values, fresh }
GuardrailDecision { id, name, message }
default_stage_message(stage: GuardrailStage) -> str
action_severity(action: GuardrailAction) -> u64
DEFAULT_APPROVAL_MESSAGE / INJECTION_REPLACEMENT : str

Vault.new() -> Vault
Vault.token_for(mut this, label: str, value: str, restorable: bool) -> str
Vault.restore(this, text: str, json_string: bool) -> str
Vault.len / contains_token / restorable_count / max_token_length(...)
label_for(category: str) -> str

detect_pii(text: str, types: Vec<str>) -> Vec<Finding>
detect_secrets(text: str, types: Vec<str>) -> Vec<Finding>
detect_keywords(text: str, words: Vec<str>, label: str) -> Vec<Finding>
score_injection(text: str, threshold: u64) -> DetectorResult
score_tool_text(text: str, threshold: u64) -> DetectorResult
tool_text(tool: ToolDef) -> str
decode_tag_chars(s: str) -> str
run_detector(spec: DetectorSpec, text: str) -> Vec<Finding>
matches_any(value: str, patterns: Vec<str>) -> bool
rule_applies(rule: GuardrailRule, ctx: ScanContext) -> bool
resolve_overlaps(findings: Vec<Finding>, text: Option<str>) -> Vec<Finding>
apply_redactions(text: str, findings: Vec<Finding>, mut vault: Vault, restorable: bool) -> RedactionResult
scan(rules: Vec<GuardrailRule>, ctx: ScanContext, segments: Vec<Segment>, mut vault: Vault) -> ScanResult
scan_with(rules: Vec<GuardrailRule>, ctx: ScanContext, segments: Vec<Segment>, mut vault: Vault,
          restorable_stages: Vec<GuardrailStage>, approval_message: str) -> ScanResult
```

## Behaviour notes

- **Loop**: steps the model with enabled, policy-visible tools. A turn may contain
  multiple `ToolCall`s, which run in order. Read calls are validated against
  their `Schema`; invalid arguments or callback errors become failed
  `ToolResult`s fed back to the model (never crash the loop). `ModelTurn` may
  carry tool calls and text; a turn with no calls is the final answer.
- **Budgets and roles**: `Budget.max_steps` caps model steps (`MaxStepsExceeded`);
  token and tool-call budgets fail with `BudgetExceeded`. `Policy` checks deny
  before allow, then per-tool roles (`default_roles` / `empty_roles_allow`).
  Denied calls are reported to the model as denied results and counted in
  `RunMetrics.denied_calls`.
- **Confirmations**: a call that is an `Action` (or flagged `confirm` / listed in
  `require_confirmation`) creates a `Pending` proposal in `ProposalBook`, with
  deterministic `proposal-1`, `proposal-2`, … ids and `expires_at = now_ms +
  confirm_ttl_ms`. Remaining calls in that turn are settled as skipped with
  `SKIPPED_FOR_CONFIRMATION` and the run returns `AwaitingConfirmation` with the
  proposal id/receipts. Approval requires a valid HMAC-SHA256 confirm token
  bound to the canonical subject and an expiry (`now_ms > expires_at` expires the
  proposal; at exact expiry it is still valid). Rejection/expiry record outcomes
  and `execute` only runs `Approved` proposals; callback failures settle
  `Failed`.
- **Confirmation tokens**: `token = "<expires_at>.<hex_hmac>"`; the HMAC covers
  the canonical JSON of the subject (sorted keys via `canonical_json`). An empty
  secret fails `EmptySecret`; malformed tokens never verify. `ConfirmTokenStore`
  tracks one-time claim hashes, release and expiry purge.
- **History**: `max_messages` and `max_tokens` both apply; whichever drops more
  wins; the newest message always rides; leading system messages stay pinned
  outside the budget. A kept tail never starts on a tool message (its assistant
  call is pulled back in). `settle_dangling_tool_calls` fills missing results
  from known outcomes, using the exported `UNFINISHED_TOOL_CALL` /
  `DECLINED_TOOL_CALL` / `EXPIRED_TOOL_CALL` notes.
- **Structured output**: after the final answer, the model is asked to restate
  it as JSON matching the schema (preferring provider-reported `structured`
  data, otherwise `extract_json` from text including fenced code blocks).
  Failed validation adds a repair instruction with the issues; total attempts
  are `1 + structured_repairs` before `StructuredOutput` is raised. The
  synthetic call id is `structured-<run_id>`.
- **Guardrails**: `score_injection` combines weighted phrase/pattern signals
  (English, Portuguese, Spanish instruction overrides, prompt-leak requests,
  jailbreak personas, role tokens, exfiltration markdown, HTML-comment
  directives, hidden Unicode tag characters, zero-width/bidi controls, base64
  payloads) with noisy-OR scoring and returns findings only at or above the
  threshold. `score_tool_text` adds tool-poisoning signals (`<important>`/role
  tags, sensitive file paths, exfiltration URLs) and re-emits injection signals
  as `tool_poisoning.*`. PII covers email, IPv4, credit card (Luhn) and CPF
  (check digits); secrets cover OpenAI/Anthropic/AWS/GitHub/GitLab/Slack/Google/
  Stripe keys, private keys, bearer tokens and generic secret markers, with
  optional type filters. Redaction stores values in a `Vault` with stable tokens
  (`[LABEL_n]` restorable or `[REDACTED_LABEL_n]` one-way) and restores plain or
  JSON-escaped text. Rules are evaluated in priority/name order; `Allow` stops
  evaluation, `Block`/`Approve` are decisive, `Redact` rewrites segments, and
  history-only (`fresh = false`) content downgrades `Block`/`Approve` to one-way
  redaction.
- **Schemas**: the JSON-Schema subset supports primitive types, open objects,
  closed objects (`additionalProperties: false`), arrays, string enums, numeric
  bounds and string length bounds; unknown keywords are ignored. Validation
  issues carry a `$.path` and a human message; arguments must parse as JSON
  before validation.

## Events

Published through `artery.diagnostics.Events` under the module name `agent`. Functions that emit
declare `needs { artery.diagnostics.Events }`; `Events.Silent` drops everything.

| Event | When it fires | Fields |
| --- | --- | --- |
| `run_started` | `run_agent` was called. | `run_id`, `actor_id`, `max_steps`, `max_tool_calls`, `max_tokens` |
| `tool_called` | A call passed validation and the callback ran, from a run, a proposal or the registry. | `tool`, `ok`, then `run_id` or `proposal_id` (none for a direct registry call) |
| `tool_denied` | A call was blocked: `policy`, `budget`, `awaiting_approval` (skipped behind a parked action) or `not_approved` (executing an unapproved proposal). | `tool`, `reason`, then `run_id` or `proposal_id` |
| `proposal_pending` | `ProposalBook.create` parked an action. | `proposal_id`, `tool`, `actor_id`, `expires_at_ms` |
| `proposal_decided` | `approve` or `reject` succeeded. | `proposal_id`, `tool`, `decision`, `decided_by` |
| `run_completed` | The run produced a final answer. | `run_id`, `steps`, `model_calls`, `tool_calls`, `input_tokens`, `output_tokens` |
| `run_failed` | `run_agent` failed. | `run_id`, `reason` (`max_steps`, `budget`, `structured_output`, `model`, `error`) |

Prompts, answers, tool arguments, results, tool errors and rejection reasons are never published.
A run that pauses for confirmation ends with `proposal_pending`, not `run_completed`. Calls to
unknown or disabled tools and calls with invalid arguments publish nothing.

## Ported vs omitted

**Ported**: message/tool types and JSON round-tripping, schema validation, tool
registry and invocation helpers, deterministic agent loop with pluggable and
scripted models, history window and dangling tool-call repair, structured output
with extraction/repair, budgets and role/allow/deny policy, confirmation
proposals/tokens/approval/rejection/execution/outcomes/receipts, and the
guardrails engine (injection, tool poisoning, PII, secrets, keywords, vault,
redaction, overlap resolution, rule scanning).

**Omitted** (out of scope for this pure core): real LLM provider clients, MCP,
async/streaming/SSE transports, durable checkpointing, authz middleware
integration, dashboard/React UI, AdonisJS IoC provider, Telescope,
Lucid/Redis storage drivers, custom/async detector registries, FFI
and external packages.

## Tests

```sh
blood test packages/artery-agent
blood test --engine vm packages/artery-agent
```

The suite has 77 tests on the native engine. The 4 in `events_tests.blood` record events, which
the VM engine refuses; the other 73 pass on both engines.
