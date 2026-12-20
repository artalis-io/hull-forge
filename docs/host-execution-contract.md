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

To target a saved overlay, append the same `--resume ID --include tsconfig.json` and any other original selections to plan and run. Match the session's provider, model, FORGE_HOST, directory and state. Pending edits block verification. Without a session the checker reads the selected checkout file. Only that file is passed on stdin. The selection digest and approved patch digest bind the surrounding revision. A pass covers the checked file alone.

Each plan expires after five minutes. The checker requires SQLite synchronous=FULL on its connection before any ledger writes. A conditional update consumes the plan before launch. This assumes trusted local storage that honors sync requests and cannot be rolled back. Restart tests cover process loss. Power-loss behavior and storage rollback remain outside the qualification. A replay fails. Receipt lookup never reruns it. An interruption can leave an uncertain operation. Inspect it before deciding on a new plan. Cancellation closes the stream. Hull warns that forcibly killing a macOS keeper can leave its child running until exit. No descendant cleanup guarantee is claimed.

The recipe converts the file to JSON through a fixed command with a 10 s deadline and 32/64/8 KiB stdin/stdout/stderr bounds. It requires a clean exit and agreement between original and converted literal boolean checks for `compilerOptions.strict` and `compilerOptions.noEmit`. It does not interpret JSONC, inherited configuration or TypeScript semantics. A changed revision at the final sampling point prevents a pass. Output digests hash the lowercase hex representation of captured bytes. No raw diagnostics enter a prompt.

For a current checkout failure, inspect the fixed instruction first. With an authorized model, the second command explicitly authorizes one headless inference attempt on the selected file. Use the same state directory. A check made with a broader selection is ineligible.

```sh
"$checker" --hull-d "$database" repair "$id"
forge --headless --repair-from "$id" --include tsconfig.json --allow-write tsconfig.json
```

Forge checks the original directory hint, selected baseline, input digest, operation, recipe and failed verdict. Only one repair claim per operation and per session is allowed. A claim authorizes one headless turn, which can involve multiple inference requests. It records a single claim before inference. A failed or interrupted attempt still consumes that repair claim. Only the fixed instruction and standard selected project context enter the normal disclosure path. The provider cannot choose an execution recipe. Explicit ordinary tasks remain separate operator decisions.

Resume the returned session with the same model and selection and repeat the write grant. Inspect `/diff`, then use `/approve` only if acceptable. Obtain a fresh plan for that session and authorize a fresh run. Stop on inconclusive results. No automatic retries or approval. A repair instruction carries no launch grant.

### Evidence and remaining gap

Native checks on 20 December 2026 passed on Forge's tsconfig. Four concurrent invocations of one approval produced one successful receipt and three consumed-operation refusals. [Selected native outcomes](evidence/standalone-live-2026-12-20/host.jsonl) omit the directory and operation IDs. A disposable copy with strict disabled failed. Restart preserved the receipt, replay was refused and a stale plan and stale repair request were refused after restoring the original. A fresh run passed and malformed JSON was inconclusive. The operator restored the file. A separate approved control overlay was verified by the native checker with a different input digest from the unchanged checkout. The controls also refused pending, stale and duplicate repair claims. Live model repair and general project verification remain unqualified.

A separate Keel compiler feasibility check used `include/keel/version.h` at `10fad338355998829987d9dd51244799fd4ef087`. Hull refused the Command Line Tools compiler because `/Library/Developer` failed its directory ownership policy. The system clang shim could not load libxcrun under the child sandbox. Neither restriction was relaxed. No Keel source was sent to inference.

### Independent review status

The requested read-only review of the initial host checker raised SQLite durability and stderr completeness findings. The implementation now sets and checks FULL on the ledger connection and compares both native byte counts, refusing stderr output. The review also called out launcher identity and test coverage. Missing absolute PWD is refused, and dedicated controls exercise process restart, expired and stale approvals, pending and accepted overlays, and repair freshness. Independent source re-review closed the checker findings and included the single-use checkout repair claim. The reviewer did not rerun tests.

### Reproducing lifecycle controls

From the Forge root, use a fresh directory. This developer-only entry has neither an execution grant nor a provider. The first process exits after a claim without finishing it. A second process checks the uncertain receipt, refuses replay and exercises pending and approved session overlays.

```sh
controls=$(mktemp -d)
HULL_STATE_DIR="$controls" hull stage-forge.ts -d :memory: -- --host-controls
hull build "$controls/src" -o "$controls/control"
id=$(HULL_STATE_DIR="$controls" "$controls/control" --hull-d "$controls/controls.db" claim)
HULL_STATE_DIR="$controls" "$controls/control" --hull-d "$controls/controls.db" reopen "$id"
```
