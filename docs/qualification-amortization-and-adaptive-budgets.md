# Provider Qualification Amortization and Feedback-Driven Adaptive Budgets (Design)

Status: **Proposed design for review** (no persistent trust caching or default budget increases implemented yet).

## 1. Feedback-Driven Adaptive Budgets

### 1.1 Why Static `8x16` / `16x32` Are Not Adopted as Defaults

Repeated cohorts on the frozen `ab55b7d` benchmark (`docs/evidence/campaign-2026-12-31/`) showed that uniformly raising budgets from `4x8` to `8x16` or `16x32` produced `1.4x–3.0x` token inflation without a demonstrated improvement in independently accepted tasks. Additional unrestricted planning budget caused easy tasks to over-read and difficult tasks to spin without external grounding.

### 1.2 Evidence-Triggered Extension Policy

Keep the constrained `4`-request / `8`-tool-call profile as the default starting allocation and authorize bounded incremental grants **only** on concrete, auditable signals:

| Trigger | Concrete Evidence Required | Bounded Grant | Disallowed Triggers |
|---|---|---|---|
| **Incomplete source acquisition** | Indexed read returned `eof: false` on an authorized file in `readFiles` / `writableFiles` not yet fully read | `+1` request / `+2` tool calls (at most once per task) | Redundant re-reads of already-fetched ranges |
| **Recoverable edit error** | Deterministic tool refusal (`stale_revision`, `edit_mismatch`, `invalid_arguments`) with no side effects | `+1` request / `+2` tool calls (at most once per task) | Transport failures, quota refusals, malformed provider streams |
| **Genuine verification rejection** | Independent Hull-VM oracle/existing run completed (`verified: true`, `accepted: false`, receipt bound to exact overlay SHA-256) | `1` bounded repair cycle (`+1` or `+2` task requests, fresh disposable guest verify) | `unqualified_image`, `quota_exceeded`, `stream_io`, `connect_failed`, verifier timeout |
| **Justified model escalation** | Worker exhausted bounded implementation + repair budget with a recorded genuine failure or explicit supervisor review | Explicit policy-approved handoff to higher-capability model | Silent automatic escalation without policy authorization |

### 1.3 Hard Upper Limits

Every adaptive policy must enforce strict, non-extensible cumulative ceilings across implementation and extension/repair phases:

- **Gross request ceiling**: `totalGrossRequests <= hardMaxRequests` (e.g., `6`–`8` requests maximum, never unbounded).
- **Tool-call ceiling**: `totalToolCalls <= hardMaxToolCalls`.
- **Cumulative token ceiling**: `totalInputTokens + totalOutputTokens <= hardMaxTokens`.
- **Wall-clock deadline**: derived once at task start (`deadlineAt = startMs + timeoutMs`); neither budget extensions nor `--stream-life` may extend `deadlineAt`.
- **No task-specific exceptions**: extensions are governed exclusively by generic protocol and verification signals, never by task ID or corpus knowledge.

---

## 2. Provider Qualification Amortization (Bounded In-Memory Session First)

> **Approved Scope Decision (2027-01-01)**: Implement qualification amortization through a **bounded live in-memory provider session first** (re-qualifying cleanly on every process restart). **Do not implement persistent SQLite trust caching at this stage.** Reconsider persistent caching only if measured in-memory results justify the added trust-state complexity.

### 2.1 Motivation

In `lib/providers/chat.ts`, `ChatCompletions.qualify()` executes a mandatory live `echo("violet")` tool-call probe. When separate OS processes run implementation, repair, and subsequent tasks, each fresh process pays `1` mandatory probe request (`25%` of a 4-request budget). Within a bounded live provider session (for example, `forge --stdio` handling implementation -> isolated Hull-VM verify -> repair -> next authorized task), reusing the in-memory qualification eliminates repeated probes without persisting trust state across restarts.

### 2.2 Trust Model and Mandatory Per-Invocation Discovery

Every session turn still performs fresh, read-only discovery (`GET /v1/models` and `GET /v1/hs/key`, costing zero inference tokens) and task-specific authorization and budget checks before consulting the in-memory qualification cache. Session reuse **never** bypasses discovery, route checks, disclosure grants, or task resource budgets.

### 2.3 Exact In-Memory Session Key

Key the in-memory qualification entry by the exact canonical digest of:

```ts
type QualificationKey = {
    schemaVersion: 1;
    origin: string;                   // e.g. "https://api.sparks.herdingsparks.ai"
    modelId: string;                  // requested model id
    servedModelId: string | null;     // discovered hs_serves (if any)
    route: string | null;             // discovered hs_route (if any)
    countedDeployment: string | null; // discovered hs_token_budget.definition SHA-256
    deploymentRecipe: string | null;  // deployment recipe/runtime identity (when present)
    credentialDigest: string;         // sha256(bearerToken) — raw secret NEVER stored
    modelMetadataDigest: string;      // canonical sha256 of discovered Model fields
    limitsDigest: string;             // canonical sha256 of discovered Catalog.limits
    reasoningEffort: string | null;   // effective configured effort (null when unset)
};
```

### 2.4 Strict Fail-Closed Invalidation Rules

A cached in-memory qualification entry is rejected — forcing a live `echo("violet")` probe before any task inference — on **any** of the following conditions:

1. **Model or served deployment change**: `modelId` or `servedModelId` changes.
2. **Deployment recipe or runtime change**: `countedDeployment` or `deploymentRecipe` / runtime metadata changes.
3. **Credential change or expiry**: `sha256(bearerToken)` differs from `credentialDigest`, or credential expiry is reached.
4. **Route or origin change**: `origin` or `route` changes.
5. **Capability or limit change**: any discovered limit or capability field (`context_length`, `max_model_len`, `max_completion_tokens`, `hs_tool_choice`, `hs_reasoning`, `reasoningFields`, `limits.*`) changes.
6. **Reasoning configuration change**: `reasoningEffort` changes.
7. **Unexpected provider response**: any `GatewayError`, protocol `Fault`, malformed SSE/tool-call frame, or HTTP error **immediately evicts** the in-memory qualification entry so the next turn re-qualifies live.
8. **Session expiry or clock anomaly**: `nowMs - verifiedAtMs > maxTtlMs` (default `3600_000` ms / 1 hour), or `nowMs < verifiedAtMs` (clock rollback fails closed).
9. **Process restart**: because state lives strictly in memory, process restart always forces fresh live qualification.

### 2.5 Auditability and Benchmark Separation

- Session telemetry records `probesExecuted`, `probesReused`, `invalidations`, and `lastInvalidationReason`, and benchmark artifacts separate `probeRequests`, `implTaskRequests`, `repairTaskRequests`, and `totalGrossRequests`.
- Paired benchmark comparisons compare like-for-like qualification modes so probe amortization is never conflated with model intelligence.
