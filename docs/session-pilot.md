# Durable session pilot

This is an offline P4 experiment. It runs one scripted fixture turn per invocation. The existing offline and Herding Sparks executables keep their in-memory journals. No VM, gateway key or network access is required.

## Try a session

Run in a trusted checkout. Use a fresh private directory and a synthetic fixture. The executable requires Hull's explicit `--hull-d` database argument. Each command below runs in a new process.

```sh
sh qualification/sessions.sh
(
    umask 077
    dir=$(mktemp -d)
    cp -R fixtures forge-session "$dir/"
    cd "$dir" || exit 1
    printf 'Session directory %s\n' "$dir"
    ./forge-session --hull-d sessions.db new demo --approve-read
    ./forge-session --hull-d sessions.db resume demo
    ./forge-session --hull-d sessions.db replay demo
    ./forge-session --hull-d sessions.db fork demo experiment 2 1 "Read once"
    ./forge-session --hull-d sessions.db resume experiment
)
```

The first turn reads the fixture. The second sees the first turn's messages but has no read approval. Replay shows sequence, session, turn, event kind, state and operation phase, plus a final resumption decision and unresolved operation IDs. It never calls a provider, asks for approval or runs a tool.

The SQLite file stores plaintext events including fixture content. Operator summaries also appear in command arguments. Keep the directory private, avoid sensitive inputs and remove the test directory when finished. No automatic expiry or encryption is provided. Replay intentionally omits content and arguments from its output.

## Branches and compaction

`fork PARENT CHILD TURN` freezes the parent history through a completed turn. Future parent and child writes are independent. Add `THROUGH_TURN "SUMMARY"` to replace the first complete turns in the child's model input with one operator-supplied user message. The example retains turn 2 verbatim. Summaries are limited to 4,096 UTF-16 code units. A child inherits existing summary coverage unless it explicitly replaces it with equal or greater coverage. Use the original parent for an earlier branch.

The full chain remains available for replay and duplicate tool-call checks. A summary cannot split a call from its result. Compaction changes the prompt only. It does not reclaim database space, transfer tool approval, or reset the 16-turn limit. There is no automatic model summarization or overflow retry.

## Failure behavior

Each append updates the expected sequence and inserts its event in one synchronous SQLite transaction. A competing writer with a stale sequence cannot append. The parent prefix is immutable. A branch is limited to 16 levels including the root, 32,768 events and 4,194,304 serialized event code units including ancestors. These limits apply per branch. No global storage quota is enforced.

Only complete conversations can resume. Failed, cancelled or incomplete turns remain inspectable. A started operation without a known result requires reconciliation. Never infer that an interrupted effect did not happen. To continue from an earlier completed turn, explicitly fork there after reviewing the unresolved operation. Forking leaves the original record unchanged.

## Evidence and limits

`sh qualification/sessions.sh` stages the database profile in a temporary directory, runs the journal tests and builds a standalone executable. The process test reopens the database, checks fresh approval and redacted replay, compares the parent before and after a compact fork, and kills a child while waiting for the scripted response. It verifies refusal to resume the incomplete turn. Operation boundaries use injected journal events. The workspace tests use an in-memory backend with synthetic ASCII data.

The [Q7 crash matrix](qualification-plan.md) remains open. It includes process termination at each real effect boundary, backend reconciliation, summary cancellation and upstream parity. The [workspace contract](hull-vm-workspace-proposal.md) is still under review. Mock tests do not establish guest isolation.
