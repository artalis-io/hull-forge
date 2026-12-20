# L2.1 independent review · 20 December 2026

**Pass for the offline contract only.** A separate Codex reviewer inspected the pending v1 specification above `a3ac11d`. The six Hull contract tests passed in an isolated copy with an inert entry point. The reviewer also checked 1,440 transitions and correlated replies using a separate oracle. The library dependency check covered 89 modules. No endpoint, credentials, native application authentication or operating-system isolation participated.

The specification verifies equality of supplied peer and record references and constructs a terminal enum. It assumes their authenticity. It returns prior outcomes after expiry or revocation and emits no new proposal in that case. Its state is an input. Passing stale or reinitialized state produced another proposal. Replacing the policy under identical references could change a destination or return an old verdict. Immutable provisioning, serialized admission, byte limits before decoding and durable recovery belong to the broker and binding. A terminal result can disclose a confidential condition. No general information-flow guarantee follows.

The coordinator clarified the broader platform document after review. The [source checksums](SHA256SUMS) cover the reviewed contract and tests. The independent [controls](controls.mjs) have adjusted import paths and a license header. They are an optional reproduction aid, independent of the Hull build and broker runtime.

From the checkout root run `shasum -a 256 -c docs/evidence/inference-contract-2026-12-20/SHA256SUMS`, then `node --experimental-strip-types docs/evidence/inference-contract-2026-12-20/controls.mjs`.
