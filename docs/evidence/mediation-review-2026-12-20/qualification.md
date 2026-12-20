# M1–M5 qualification receipt · Forge Level 1

Accepted on 20 December 2026 after a separate Codex source review with a conditional pass. The owner accepted the reported evidence and documented trust model. The containing Git commit signs this receipt and its evidence. The owner did not independently inspect the sources.

The reviewed increment is based on P0 `12cb8813f5d47885678d8d7ae520bc2b130016f9`. The [snapshot verifier](snapshot.py) covers 166 files with aggregate SHA-256 `557c26c86c54b4989411753b6f667d96f1ce5fb05cc7c3299f8f45e3563b6af3`. Run the [reproduction script](run.sh) at this commit.

## Accepted scope

Under trusted Forge application composition, all eight supported inference paths require authorization bound to the exact serialized body and configured destination before dispatch. The shared SQLite attempt insert defines the revocation cutoff. A missing confirmation leaves the outcome uncertain. Credentialed discovery GETs have a separate allowlist.

The [review record](README.md) covers eight independent authorizations under concurrency, one redemption among 32 scheduled contenders, revocation between reservation and attempt, restart and failed SQLite writes. Failed reservations and failed attempt writes produced zero sends. A failed confirmation followed a send and closed the stream. All ten deliberately defective [model controls](correspondence.md) were detected.

## Assurance limits

- Provenance is session-level. Fine-grained information-flow tracking remains unproven.
- The gateway must enforce physical deployment identity.
- Abstract formal verification does not establish runtime refinement.
- Complete mediation is qualified within the trusted Forge application architecture. Arbitrary compromised application code is outside this claim.

Platform enforcement and general confidentiality remain unqualified. Automatic review delegation stays disabled. Frontier benchmarking remains deferred.
