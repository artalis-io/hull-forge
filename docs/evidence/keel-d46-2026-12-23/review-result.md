# Independent review and lifecycle correction

On 2026-12-23 one independent Codex reviewer reproduced the [preflight](review-preflight.md) finding. Revoking disclosure authority left the original queue able to admit and claim work. The execution timeout did not expire an idle grant.

The corrected candidate covers 39 files against `28a411f8935a73ee6a8f1cdfa7605896e820ad8a`. The SHA-256 digest of its sorted `shasum -a 256` path manifest is `0f8c789742f311e3a3654e21ff8614687c3285688613fb624d5fbcf06af1177a`. This report was added after the freeze. All candidate hashes matched at independent re-review and again in the working tree.

## Independent disposition

Re-review passed. Preauthorization requires an absolute expiry. A binding-specific operator command durably revokes inference authority in the private queue. Admission, claim, continuation and disclosure accounting share the same SQLite predicate.

- Six independent controls crossed expiry and revocation with new, queued and suspended work. Two additional controls reopened on-disk queues in separate processes. Neither cutoff allowed new work, continuation links, reservations or attempts. Replay retrieved existing status only.
- An earlier reservation could not progress to an attempt after cutoff. An already committed attempt could still confirm. A missing deadline and incorrect revocation binding were refused. Repeating a valid revocation was harmless.
- The reviewer checked changed prompts, IDs, profiles and revisions, duplicate delivery, stale inventories, read-only selections, lexical hints and separation of private path diagnostics from public results.
- Both private Keel reconstructions retained three obligations. The recovered digests returned `proposal_unavailable` through MCP with zero patch releases. Interrupted attempts and incomplete selections were refused.

## Author regression runs

macOS ARM64, Hull 0.30.3. Core 151/151, delegation 14/14, queue 4/4. Native MCP inspection, jobs, incremental continuation and noninteractive Codex with a simulated provider passed. TypeScript, 158-module architecture checks, retry authorization and seven disclosure profiles passed. Both earlier D4 recovery fixtures and both D4.6 Keel records passed offline replay including release and prerelease C and C++ checks on disposable copies.

The trusted host clock and durable private database are premises. Restoring a pre-revocation backup can restore earlier authority. An attempt committed before revocation may already have disclosed information. Recovery grants no delivery or verification authority. No live inference ran in this review. Keep the [original MCP6 results](README.md#mcp6-observed-results) in cumulative accounting and compare matched executions separately.
