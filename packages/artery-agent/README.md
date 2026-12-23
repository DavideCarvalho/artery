# artery.agent

Blood port of the pure, synchronous core of the AdonisJS Agora agent package
(`agora-agent/packages/adonis/src`).

Source: `adonis-agent/packages/adonis/src`
(`types.ts`, `agent-loop.ts`, `confirm-token.ts`, `action-proposal-*.ts`,
`guardrails/*`).

Everything is deterministic and side-effect free: time is an explicit
`now_ms: u64` / `started_at_ms`, tool execution is an injected
`(ToolRequest) -> Result<str, str>` callback, and the model is the service
[`artery.ai.Model`](../artery-ai/README.md), with `Model.Scripted` for tests. What the callback
and the model layer reach is up to them.

**No provider for a real model is shipped.** [Writing one](../artery-ai/README.md#writing-a-provider)
is a layer of `artery.ai.Model`.

## Where things live

The agent is the loop and what governs it. Messages and models are in
[`artery.ai`](../artery-ai/README.md); tools and schemas are in
[`artery.mcp`](../artery-mcp/README.md). This package depends on both and on `artery.diagnostics`.

| File | Contents |
| --- | --- |
| `types.blood` | `AgentError`, `RunStatus`, `RunMetrics`, `find_opt` |
| `tool_calls.blood` | `call_result`, `invoke_tool` |
| `governance.blood` | budgets/policy, confirmation subjects/tokens, proposal book, outcomes |
| `runner.blood` | `LoopConfig`, `run_agent`, `AgentPart` |
| `generate.blood` | `Options`, `generate_text`, `stream_text` |
| `guardrails.blood` | injection/tool-poisoning/PII/secret/keyword detectors, vault, redaction, rule scan |

## A prompt and tools

`generate_text` and `stream_text` run the same loop as `run_agent`, with the same budgets,
permissions, approvals and events, over tools such as those of a service that derives
[`artery.mcp.Tools`](../artery-mcp/README.md#tools-from-a-service).

```blood
@derive(artery.validate.Input)
struct City { name: str }

@derive(std.Json)
struct Forecast { rain: bool }

@derive(artery.mcp.Tools)
service Weather {
    /// The weather in a city, now.
    @artery.mcp.read fn weather(input: City) -> Forecast
}

fn rain_in_porto(now_ms: u64) -> str
    needs { Weather, artery.ai.Model, artery.diagnostics.Events } fails { artery.agent.AgentError } {
    let options = artery.agent.Options.new(now_ms)
    options.actor_id = "ana"
    let prompt = artery.ai.Prompt { system: "Be brief.", prompt: "Will it rain in Porto?" }
    let result = artery.agent.generate_text(prompt, Weather.tools(), { request => Weather.call(request) }, mut options)?
    result.text.clone()
}

fn watched(now_ms: u64, show: str -> ()) -> artery.agent.AgentRunResult
    needs { Weather, artery.ai.Model, artery.diagnostics.Events, std.sys.Stdio } fails { artery.agent.AgentError } {
    let options = artery.agent.Options.new(now_ms).with_max_steps(4)
    let prompt = artery.ai.Prompt { prompt: "Will it rain in Porto?" }
    artery.agent.stream_text(prompt, Weather.tools(), { request => Weather.call(request) }, mut options) { part =>
        match part {
            .Text { text } => show(text)
            .ToolCall { name, .. } => std.sys.Stdio.eprintln("calling $name")
            .ToolResult { result } => std.sys.Stdio.eprintln("${result.name} answered")
            .StepFinished { step, .. } => std.sys.Stdio.eprintln("step $step done")
            .Thinking { .. } => {}
        }
        true
    }?
}
```

The result is an `AgentRunResult`: `text`, `usage` (all model calls added up), `stop`,
`messages`, `status`, `proposal_id`, `receipts` and `metrics`.

- `Options.new(now_ms)` allows 8 steps and, unlike `Policy.new`, refuses a tool with `roles` to
  an actor with none. Set `actor_id`, `actor_roles`, `tenant_ref`, `policy` as you need.
- An action is not run: the status is `AwaitingConfirmation` and the proposal waits in
  `options.proposals`, to approve and execute as with `run_agent`. Keep the `options`.
- When the function given to `stream_text` answers `false`, the status is `Canceled`: a turn
  being written is canceled, and no further tool runs.
- A run that still wants tools after its last step fails `MaxStepsExceeded`, as `run_agent`
  does, and what it wrote is not returned.

## Changed in 0.9.0

- `AgentPart` has a new variant, `ToolInput { id, name, input: std.json.Value }`, sent once per
  call when its arguments are complete and before the tool runs, also for a call that is then
  refused. A `match` on `AgentPart` has to handle it. `input` is a string when the model did not
  write JSON. Answering `false` to it stops the run before the tool.
- `AgentPart` no longer derives `Show`; it implements it.
- `ProposalBook.to_json()` and `ProposalBook.from_json(text)` keep a book between requests. A
  document that `to_json` did not write fails with `BookError.Invalid`: it is never read as an
  empty or a partial book.

[`artery.chat`](../artery-chat) puts these together for a chat in the browser.

## Changed in 0.7.0

Breaking, with no aliases: Blood is pre-alpha and so is this.

| Was | Now |
| --- | --- |
| `run_agent(mut model, registry, ..)` | `run_agent(registry, ..)` inside `provide { <a layer of artery.ai.Model> }` |
| `artery.app.run_agent_as(mut model, registry, ..)` | `run_agent_as(registry, ..)`, the same way |
| `run_agent<M: artery.ai.ModelProvider>` | `needs { artery.ai.Model, .. }`; a function that calls it declares it too |
| `ScriptedModel.new(turns)` | `artery.ai.Model.Scripted(turns)`, read through `artery.ai.ModelScript` |

The loop itself behaves as before: budgets, approvals, guardrails and events are unchanged.

## Moved in 0.4.0

A breaking change: there are no aliases under the old names.

| Was in `artery.agent` | Now |
| --- | --- |
| `Schema`, `ValidationIssue`, `validate_schema`, `validate_args`, `issues_summary` | `artery.mcp` |
| `ToolKind`, `ToolDef`, `ToolRequest`, `ToolRegistry`, `normalize_tool_output`, `parse_json_opt` | `artery.mcp` |
| `AgentError.DuplicateTool` | `artery.mcp.ToolError.DuplicateTool`, what `register` now fails with |
| `ToolRegistry.call_result(call, exec)` | `artery.agent.call_result(registry, call, exec)` |
| `ToolRegistry.invoke(name, args, exec)` | `artery.agent.invoke_tool(registry, name, args, exec)` |
| `Role`, `Message`, `MessageUsage`, `ToolCall`, `ToolResult`, `Conversation` | `artery.ai` |
| `ModelRequest`, `ModelTurn`, `ModelProvider`, `ScriptedModel` | `artery.ai` |
| `HistoryWindow` and the rest of `history.blood` | `artery.ai` |
| `extract_json`, `repair_instruction`, `DEFAULT_STRUCTURED_OUTPUT_INSTRUCTION`, `StructuredOutputFailure` | `artery.ai` |
| `ModelProvider.complete ... fails { AgentError }` | `fails { artery.ai.AiError }`; the loop still raises `AgentError.Model` |
| `AgentError.Disabled`, `AgentError.InvalidInput` | removed, nothing raised them |
| `tool_called` event on module `agent` | on module `mcp` |

## Public API

### Errors, runs and tool calls (`types.blood`, `tool_calls.blood`)

```blood
AgentError: NotFound | Forbidden | InvalidArgs | MaxStepsExceeded | BudgetExceeded |
            ProposalNotApproved | ProposalState | ProposalExpired | InvalidToken |
            StructuredOutput | Model | EmptySecret
error_message(AgentError) -> str

RunStatus: Completed | AwaitingConfirmation
RunMetrics { steps, model_calls, tool_calls, tool_errors, denied_calls,
             confirmations_requested, input_tokens, output_tokens, elapsed_ms }

call_result(registry, call: artery.ai.ToolCall, exec) -> artery.ai.ToolResult
invoke_tool(registry, name: str, args: str, exec) -> artery.ai.ToolResult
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
ProposalBook.to_json() -> str
ProposalBook.from_json(text: str) -> ProposalBook fails { BookError }
```

### Agent loop (`runner.blood`)

```blood
LoopConfig { system, structured_output, structured_repairs = 1, started_at_ms,
             actor_id, tenant_ref, run_id, confirm_ttl_ms, actor_roles,
             from_transcript, transcript }
LoopConfig.new() / with_system / with_structured_output / with_structured_repairs
AgentRunResult { status, text, messages, metrics, structured, proposal_id, receipts }
restatement_messages(messages, answer: str, from_transcript: bool) -> Vec<artery.ai.Message>
SKIPPED_FOR_CONFIRMATION : str

run_agent(
    registry: artery.mcp.ToolRegistry,
    exec: (artery.mcp.ToolRequest) -> Result<str, str>,
    mut proposals: ProposalBook,
    user_text: str,
    config: LoopConfig,
    policy: Policy,
    now_ms: u64,
) -> AgentRunResult needs { artery.ai.Model, artery.diagnostics.Events } fails { AgentError }
```

A failure of the model, whatever its `artery.ai.AiError`, ends the run with `AgentError.Model`.
A layer that wraps `artery.ai.Model` can record which it was.

### Tools that reach a database or the network

The callback is a closure or a function, and it uses the services of the function that passes it
in. That function declares them in its `needs`; leaving one out is a compile error. The same
holds for `call_result`, `invoke_tool` and `ProposalBook.execute`.

```blood
pub service Stock {
    fn count(item: str) -> u64
}

pub layer Stock.Fixed: Stock {
    fn count(_item: str) -> u64 {
        7
    }
}

pub fn answer(question: str, mut book: artery.agent.ProposalBook) -> str
    needs { Stock, artery.ai.Model, artery.diagnostics.Events }
    fails { artery.agent.AgentError, artery.mcp.ToolError } {
    let tools = artery.mcp.ToolRegistry.new()
    tools.register(artery.mcp.ToolDef.read("count", "How many are left", artery.mcp.Schema.object()))?
    let run = artery.agent.run_agent(
        tools,
        { call => .Ok("${Stock.count(call.name)}") },
        mut book,
        question,
        artery.agent.LoopConfig.new(),
        artery.agent.Policy.new(),
        0,
    )?
    run.text.clone()
}

test "the agent asks the stock and answers" {
    let call = artery.ai.ToolCall.new("c1", "count", "{}")
    provide {
        Stock.Fixed,
        artery.diagnostics.Events.Silent,
        artery.ai.Model.Scripted([
            artery.ai.ModelTurn.new("").with_calls([call]),
            artery.ai.ModelTurn.new("seven left"),
        ]),
    } {
        let book = artery.agent.ProposalBook.new()
        assert answer("how many?", mut book)? == "seven left"
        let results = artery.ai.ModelScript.requests()[1].messages[1].tool_results ?? []
        assert results[0].output == "7"
    }
}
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
## Events

Published through `artery.diagnostics.Events` under the module name `agent`, except `tool_called`,
which the tool registry publishes under `mcp`. Functions that emit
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

**Ported** (with `artery.ai` and `artery.mcp`): deterministic agent loop with pluggable and
scripted models, structured output, budgets and role/allow/deny policy, confirmation
proposals/tokens/approval/rejection/execution/outcomes/receipts, and the
guardrails engine (injection, tool poisoning, PII, secrets, keywords, vault,
redaction, overlap resolution, rule scanning).

**Omitted** (out of scope for this pure core): real LLM provider clients,
async/streaming/SSE transports, durable checkpointing, authz middleware
integration, dashboard/React UI, AdonisJS IoC provider, Telescope,
Lucid/Redis storage drivers, custom/async detector registries, FFI
and external packages.

## Tests

```sh
blood test packages/artery-agent
blood test --engine vm packages/artery-agent
```

The suite has 53 tests, all passing natively. The VM engine refuses 18 of them, because they
record events or use `artery.ai.Model.Scripted`, whose state needs the native engine; the other
35 pass on both. The rest of what was 77 tests moved with the code:
11 to `artery.mcp` (schema 6, registry 5) and 14 to `artery.ai` (history 7, structured 3, types 4).
