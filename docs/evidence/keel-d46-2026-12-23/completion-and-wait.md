# Offline completion and result wait checks

On 2026-12-24 the working tree based on `e2c6fb9` was tested on macOS ARM64 with Hull 0.30.3. The [live MCP6 results](mcp6-rerun.md) remain unchanged.

## Final edit batch

The native worker fixture in `qualification/incremental.sh` used a two-request limit. A synthetic provider returned a probe and one final batch. The worker saved both files and delivered an unverified patch with all three outstanding obligations. The same completion declaration with only one required file changed returned `missing_required_changes` and stored zero deliverable proposals. Both checkout files remained unchanged.

The project tests rejected malformed and duplicate declarations, mixed prose and multiple calls. A stale operation returned no terminal answer. Replaying private copies of B and C with the rebuilt recovery executable reproduced the saved inspection metadata byte for byte. Neither suspension acquired a proposal.

## Supervisor result calls

The timing test in `qualification/test_mcp_queue.ts.in` uses B's recorded result offsets from submission, excluding the initial submission response and the external verifier's last lookup. It models suspension at 33,867 ms using the recorded worker start and elapsed time. The ten original immediate polls observed suspension at 34,468 ms.

With the same first lookup at 3,982 ms, a simulated 20,000 ms wait returned the running state at 23,982 ms. A second wait observed suspension at 33,982 ms. The two calls produced two release records. Internal checks ran every 250 ms. This replay omits client think time between waits, database latency and transport overhead. It establishes no live token or cost savings.

## Regression scope

Core 152/152, delegation 14/14 and queue 6/6 passed. The native inspection and jobs clients, noninteractive Codex with a local simulated provider, legacy MCP, incremental worker, seven disclosure profiles and retry controls passed. TypeScript and architecture checks passed across the existing 158-module architecture. No live model or fleet change was involved.

## Independent source review

The independent reviewer reported no blockers. An isolated run passed 155/155 tests including three additional control groups. These exercised failed persistence, cancellation during save, mixed calls and prose, scope, unresolved questions, successful completion, asynchronous errors, oversized results and rejected waits without releases. The extra controls ran outside the checkout.

The wait cap bounds requested sleep time. Database work and scheduler delays add overhead. A cancellation sent through the same serial stdio connection waits behind the pending result request.
