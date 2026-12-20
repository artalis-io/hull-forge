# Authorized host verification

## Experimental configuration check on macOS ARM64

This separate native entry checks two literal flags in a strict JSON `tsconfig.json`. The default Forge application retains zero execution grants. The checker has one command, no inference endpoint, no credential prompt and no checkout write grant. **This runs on the developer host without VM isolation.**

Build from the Forge source directory on Hull 0.30.3. Keep the executable and state directory outside the project. This recipe pins the local macOS `/usr/bin/plutil` digest. Hull refuses a different binary.

```sh
stage=$(mktemp -d)
HULL_STATE_DIR="$stage" hull stage-forge.ts -d :memory: -- --host-check
hull build "$stage/src" -o "$stage/forge-check"
export HULL_STATE_DIR="$(mktemp -d)"
checker="$stage/forge-check"
database="$HULL_STATE_DIR/forge.db"
"$checker" --hull-d "$database" plan
```

Run the last command in the target directory. The explicit absolute database argument is required here because this HTTP-free build otherwise failed to initialize `hull:db`. Keep using the same private state directory for subsequent invocations, including Forge sessions. Never accept a repository-provided database. The launcher must supply an accurate absolute PWD. It is an assertion, not an authenticated directory handle. The selection and content hashes bind the checked bytes.

Inspect the proposal, source and digest. Only an operator may authorize the displayed operation. Substitute its ID for `$id`.

```sh
"$checker" --hull-d "$database" run "$id"
"$checker" --hull-d "$database" receipt "$id"
```

To target a saved overlay, append the same `--resume ID --include tsconfig.json` and any other original selections to plan, run and repair. Match the session's provider, model, FORGE_HOST, directory and state. Pending edits block verification. Without a session the checker reads the selected checkout file. Only that file is passed on stdin. The selection digest and approved patch digest bind the surrounding revision. A pass covers the checked file alone.

Each plan expires after five minutes. The checker requires SQLite synchronous=FULL on its connection before any ledger writes. A conditional update consumes the plan before launch. This assumes trusted local storage that honors sync requests and cannot be rolled back. Restart tests cover process loss. Power-loss behavior and storage rollback remain outside the qualification. A replay fails. Receipt lookup never reruns it. An interruption can leave an uncertain operation. Inspect it before deciding on a new plan. Cancellation closes the stream. Hull warns that forcibly killing a macOS keeper can leave its child running until exit. No descendant cleanup guarantee is claimed.

The recipe converts the file to JSON through a fixed command with a 10 s deadline and 32/64/8 KiB stdin/stdout/stderr bounds. It requires a clean exit and agreement between original and converted literal boolean checks for `compilerOptions.strict` and `compilerOptions.noEmit`. It does not interpret JSONC, inherited configuration or TypeScript semantics. A changed revision at the final sampling point prevents a pass. Output digests hash the lowercase hex representation of captured bytes. No raw diagnostics enter a prompt.

For a current checkout or approved-overlay failure, inspect the fixed instruction first. With an authorized model, the second command explicitly authorizes one headless inference attempt on the selected file. Use the same state directory. A check made with a broader selection is ineligible. For an approved overlay, append `--resume SESSION` to both commands with the same model, host and provider used by that session. The checker command also needs `--include tsconfig.json` in that case.

```sh
"$checker" --hull-d "$database" repair "$id"
forge --headless --repair-from "$id" --include tsconfig.json --allow-write tsconfig.json
```

Forge checks the original directory hint, selected baseline, input digest, operation, recipe and failed verdict. A resumed repair must match the receipt's session and approved overlay digest with no pending edits. Only one repair claim per operation and per session is allowed. A claim authorizes one headless turn, which can involve multiple inference requests. It records a single claim before inference. A failed or interrupted attempt still consumes that repair claim. Only the fixed instruction and standard selected project context enter the normal disclosure path. The provider cannot choose an execution recipe. Explicit ordinary tasks remain separate operator decisions.

Resume the returned session with the same model and selection and repeat the write grant. Inspect `/diff`, then use `/approve` only if acceptable. Obtain a fresh plan for that session and authorize a fresh run. Stop on inconclusive results. No automatic retries or approval. A repair instruction carries no launch grant.

### Evidence and remaining gap

Native checks on 20 December 2026 passed on Forge's tsconfig. Four concurrent invocations of one approval produced one successful receipt and three consumed-operation refusals. [Selected native outcomes](evidence/standalone-live-2026-12-20/host.jsonl) omit the directory and operation IDs. A disposable copy with strict disabled failed. Restart preserved the receipt, replay was refused and a stale plan and stale repair request were refused after restoring the original. A fresh run passed and malformed JSON was inconclusive. The operator restored the file. A separate approved control overlay was verified by the native checker with a different input digest from the unchanged checkout. The controls also refused pending, stale and duplicate repair claims. Live model repair and general project verification remain unqualified.

A separate Keel compiler feasibility check used `include/keel/version.h` at `10fad338355998829987d9dd51244799fd4ef087`. Hull refused the Command Line Tools compiler because `/Library/Developer` failed its directory ownership policy. The system clang shim could not load libxcrun under the child sandbox. Neither restriction was relaxed. No Keel source was sent to inference.

### Independent review status

The requested read-only review of the initial host checker raised SQLite durability and stderr completeness findings. The implementation now sets and checks FULL on the ledger connection and compares both native byte counts, refusing stderr output. The review also called out launcher identity and test coverage. Missing absolute PWD is refused, and dedicated controls exercise process restart, expired and stale approvals, pending and accepted overlays, and repair freshness. Independent source re-review closed the checker findings and included the single-use checkout repair claim. The reviewer did not rerun tests. The subsequent overlay-repair extension, verification status projection, development job client, progress work and campaign code were outside that review. The original checker was signed off in `eb7737f`. The extensions await separate review and sign-off.

### Reproducing lifecycle controls

From the Forge root, use a fresh directory. This developer-only entry has neither an execution grant nor a provider. The first process exits after a claim without finishing it. A second process checks the uncertain receipt, refuses replay and exercises pending and approved session overlays.

```sh
controls=$(mktemp -d)
HULL_STATE_DIR="$controls" hull stage-forge.ts -d :memory: -- --host-controls
hull build "$controls/src" -o "$controls/control"
id=$(HULL_STATE_DIR="$controls" "$controls/control" --hull-d "$controls/controls.db" claim)
HULL_STATE_DIR="$controls" "$controls/control" --hull-d "$controls/controls.db" reopen "$id"
```

## Proposed general build contract

See the [upstream development execution proposal](hull-development-execution.md) for the minimum Hull interface, platform differences and acceptance gates.

Verify an approved Forge patch with `hull test .` in a disposable copy. The harness must be able to answer which bytes ran, which effects the operator authorized, how it knows the process tree ended, and whether the result still applies. Editing the checkout and verifying a proposed revision are independent actions.

## Ownership

| Component | Responsibility |
|---|---|
| Workspace | Freeze the full authorized input tree and overlay, including relevant uncommitted changes. Record excluded files. Refuse an incomplete recipe input. |
| Change manager | Obtain digest-bound review and approval. Track application separately. Approval of a patch cannot authorize execution. |
| Operator recipe registry | Resolve a stable recipe ID to executable identity, literal argv, environment allowlist, root-relative working directory, allowed tools and effects, resource bounds and acceptance rules. Keep this registry outside repository control. |
| Execution authority | Show the operator the revision, commands, working directory, descendant permissions, filesystem effects, network policy and limits. Bind one grant to this exact intent. Refuse unsupported restrictions. |
| Backend | Materialize the approved tree, start and supervise the process group, stream bounded output, persist terminal evidence and reconcile after restart. |
| Verifier | Check receipt identity, completion and recipe-specific results. Report stale, incomplete and failed outcomes separately. |
| Agent | Inspect authorized diagnostics, propose repairs and request fresh verification. It cannot change a grant or assert a passing result. |

## Request and result

A versioned intent contains a fresh operation ID, backend and version, opaque workspace reference, complete tree digest, overlay digest, toolchain identity, recipe digest, environment digest, limits and grant expiry. Hash a canonical fixed-order encoding. The S1 selection hash covers too few files to stand in for the full input tree. Resolve paths under the admitted root. Preserve modes and file bytes, refuse unsupported links and special files. Keep staging, outputs and the operation ledger outside the checkout. Refuse inherited provider credentials and implicit shell interpretation.

A backend advertises its **enforced** capabilities before approval. Its operations are submit, observe after sequence, cancel and reconcile by ID. Submit returns the existing operation for identical intent and refuses conflicting reuse. Persist intent before spawn. A lost acknowledgement permits observation and reconciliation only. Never infer absence of execution from an empty output log.

1. Reserve the operation, materialize inputs and verify the content digest. Recheck grant validity and revocation immediately before launch.
2. Persist launch intent, then create the job. Give the job a stable native identity independent of PID reuse. If ownership cannot be recovered, fence the job and record unknown delivery.
3. Enforce wall time, process count, memory, CPU, disk and independent stdout/stderr byte limits as declared. Store sequence, stream, byte offset, truncation and digest. Treat all diagnostics as untrusted project data. No automatic provider disclosure.
4. Cancel the whole tree on request, deadline or resource breach. Drain bounded output and wait for confirmed termination. Preserve exit code, signal, cancellation and timeout independently. Unknown descendants keep the job fenced.
5. Persist a terminal receipt before reporting success. Bind it to the intent, measured input, backend, toolchain, observed effects, start and end times, terminal facts, output digests and cleanup state. Recheck the candidate revision before crediting a pass. A newer revision keeps the historical receipt and needs new verification.

A pass requires the expected tests to run and pass, clean termination of all descendants, complete required evidence and matching revision. Distinguish tool failure, test failure, cancellation, stale input and indeterminate delivery. A zero exit code alone is insufficient. Report verified scope separately from checkout application. Cap repair attempts and cumulative time explicitly. Stop on inconclusive outcomes.

## Runtime feasibility and release gates

The reviewed Hull [command broker](https://github.com/artalis-io/hull/blob/v0.30.3/docs/design/exec_broker.md) supports declared commands, bounded I/O and deadlines. Its [child working directory](https://github.com/artalis-io/hull/blob/v0.30.3/src/hull/cap/exec_broker.c#L1350) and restrictions on child process creation prevent assuming normal build-tree behavior. Preserve this profile. Request a separate opt-in development execution capability with admitted working directory, controlled descendants and restart-safe job ownership. No shell fallback. The VM adapter can later satisfy the same result interface with distinct enforcement claims.

Use real pinned workloads. First exercise Forge's own test recipe against a known regression and its fix. Then verify a Keel target requiring compiler and linker descendants. For each platform capture host tool versions, observed limits and evidence of tree cleanup. Interrupt a running build, change the overlay before completion, exhaust output and restart the controller during launch. Require an explicit non-pass in every inconclusive case, no duplicate launch and no modification of the original working tree. Only then enable a bounded build–diagnose–repair cycle.
