# Model routing for delegated workers

[Roadmap step 4](roadmap.md#development-supervision-workstream) · Offline preview, slices A–C

Forge can replay a frozen comparison and recommend a deployment for operator review. It cannot launch that deployment. The existing [explicit worker command](delegation.md) is unchanged. The [first synthetic trial](routing-trial.md) measured one worker. No model or fleet has qualified through this work.

## Run locally

From the repository root with Hull 0.30.3 and Python 3, build and test the isolated entry point. The example prints the complete v1 input, including a tiny TypeScript fixture.

```sh
sh qualification/route.sh
python3 qualification/route.py --example > /tmp/forge-routing-example.json
./forge-route --evaluate < /tmp/forge-routing-example.json
./forge-route --preview < /tmp/forge-routing-example.json
```

The example locates one definition and one caller. The symbol baseline scores 1/1. Preview refuses with `baseline_quality` because one success provides little evidence. The test driver also generates larger synthetic cohorts to exercise recommendations and refusals. These generated examples test the arithmetic only.

Both modes read one JSON document up to 4 MiB from stdin. Exit 0 includes policy refusals. Exit 2 indicates invalid options or input. Preview returns a compact decision with exclusion codes or a single refusal reason. Evaluation adds the manifest, per-deployment counts, economics and uncertainty. Neither mode emits fixture bodies or individual answers. Use non-sensitive identifiers. The entry point grants no network, filesystem, database or inference capabilities.

## Responsibilities

| Component | Responsibility |
|---|---|
| Future task allocator | Compare deterministic execution, supervisor work and delegation using the same acceptance oracle. Invoke the selector only when considering delegation. |
| [Preview input](../lib/preview/input.ts) | Decode operator records, validate bounds and uniqueness, align observations by fixture ID. |
| [Evaluation](../lib/evaluation/paired.ts) | Score the known answers, compute paired evidence and aggregate measurements. The [symbol comparator](../lib/evaluation/symbols.ts) is a separate B1 diagnostic. |
| [Selector](../lib/routing/selector.ts) | Consume [normalized values](../lib/routing/contracts.ts) and an explicit time. Filter and order worker deployments deterministically. |
| [Preview entry](../qualification/route.ts.in) | Compose the offline pipeline and serialize one result. |
| Future provider adapter | Normalize dated deployment facts and enforce destination binding before disclosure. |
| Future controller and ledger | Own approval, atomic claim, immutable receipt, cancellation and terminal replay. The inference meter retains per-attempt accounting. |

The [dependency check](../qualification/architecture.py) covers transitive imports including types. The selector has no dependency on evaluation, task text, provider discovery, clocks, prices, worker lifecycle or storage. Existing runtime modules cannot import this preview.

## Input and trust boundary

Use the generated example as a template. Supply a complete, operator-controlled record. The preview checks internal consistency. It cannot authenticate a measurement, a deployment, its locality or the supplied time. Never source policy or deployment facts from project instructions or worker answers.

- `now` and `measuredAt` are integer Unix seconds. The policy pins a cohort revision, a fixed baseline deployment, approved host/model/deployment triples with disclosure classes, a native objective and explicit thresholds. Each revision must identify an immutable record. Freeze the planned workers and all thresholds before observing results.
- The cohort fixes the supervisor, corpus, oracle, toolset and capability profile. Change the revision when any component or observation changes. Use 1–8 globally distinct worker deployments across individually approved Herding Sparks hosts and 1–512 distinct task IDs. Each deployment pins its own host, model and disclosure grants. Approval of one host conveys no permission to use another host or move a deployment. Preserve an observation for every deployment and task, including failures.
- Requested and tested profiles must agree on task class, language, domain, reasoning steps, risk, verification, structured output, read-only tool set and tested context band. Use an independently measured effective context and output cap per deployment. A small naming review provides no evidence for ownership analysis. Report structured-output and tool failures separately. When required, either failure makes the result unacceptable.
- Supply `input` from the existing prompt and schema [estimator](../lib/context/budget.ts), minimum `output` and a tool-result reserve including framing. A tool task budgets a conservative 1,024-token probe (512 input and 512 output), one answer and a follow-up that includes the prior answer and tool result. Check remaining requests, tokens, context, p95 time and peak memory. A measured percentile cannot guarantee a deadline.
- Only a positive local route, matching disclosure grant, supported tools and complete usage can qualify. An expired, future, mismatched or undersampled cohort yields a refusal. An ineligible baseline also forces refusal. For eligible alternatives compare total units per accepted task, then lower p95 latency, then lexical deployment ID. Require positive savings against the baseline. A zero baseline cost leaves no demonstrated savings.

## Paired evaluation

| Phase | Independent oracle | Availability |
|---|---|---|
| B1 locate | Exact sets of definition and caller spans. Each label uses `def:path:line:start:end` or `call:path:line:start:end`, one-based UTF-16 columns with exclusive end. | Replay plus deterministic symbol ranking on supplied files. Ambiguous names, same-file callers and bounded caller lists can limit recall. |
| B2 explain | Exact set of externally verified Hull assertion IDs. | Replay of normalized claims. Free text needs independent adjudication first. |
| B3 review | Exact set of seeded finding IDs. Count misses and false positives separately. | Replay. Critical IDs are a subset of expected findings. |
| B4 bounded edits | Independent review, tests and isolated verification. | Disabled. |
| B5 complex edits | Full isolated qualification on representative workloads. | Disabled. |

For a real evaluation, hold the supervisor, tool definitions, fixtures, verification and operating conditions constant across heterogeneous workers. Record observations independently for each immutable deployment. Acceptance requires completion, required format and tool success, and exact answers. Any missed critical finding or invalid response on a critical fixture vetoes that worker. This veto gives no statistical guarantee about unseen critical events.

### Statistical gate

For 96/100 successes, the descriptive two-sided 95% Wilson interval is approximately 90.16%–98.43%. Even 98/100 fails to establish a 95% floor here. The gate uses one-sided exact binomial limits computed by numerical inversion. See [NIST on Wilson and binomial limits](https://www.itl.nist.gov/div898/handbook/prc/section2/prc241.htm).

For a fixed cohort of K deployments, allocate tail probability 0.05/(3K) to each bound using [Bonferroni simultaneous coverage](https://itl.nist.gov/div898/handbook/prc/section4/prc473.htm). Let L(k) be the lower success probability bound for k events in n tasks. Count gains G where only the candidate passes and losses F where only the baseline passes.

1. Require L(accepted) at or above the absolute floor for every eligible worker, including the baseline.
2. The acceptance difference is the gain probability minus the loss probability. Its conservative lower bound is L(G) + L(n − F) − 1. Require it strictly above the negative non-inferiority margin. The baseline compared to itself has difference zero.
3. Round lower bounds down to integer basis points. The report retains the counts, rate and descriptive Wilson interval.

This provides at least 95% simultaneous coverage under independent, identically distributed representative task draws within one prespecified comparison. Pairing allows dependence between workers on a task. Repeated looks, correlated variants, omitted workers, cherry-picked tasks and tuning against the test set invalidate that interpretation. Unique IDs alone cannot enforce the sampling design. Small margins may require more than the current 512-task limit. Keep the refusal in that case.

### Economics

Record whole-task totals including probes, retries, failed attempts, tool rounds and supervisor overhead. Supply integer accelerator milliseconds, millijoules (`energyMj`), elapsed milliseconds, supervisor tokens, external expenditure in millionths of one declared currency, worker input/output tokens and retry counts. Each value is bounded by 3,000,000 per task to keep scaled ratio comparisons exact. Missing metrics invalidate the comparison. Zero means measured zero.

Evaluation divides each total by accepted tasks, returning null when none passed. It reports maximum memory in MiB and nearest-rank p95 latency separately. Policy chooses one native objective. There is no implicit exchange rate between idle accelerator time and external spending. A future versioned pricing policy can value the retained measurements under different fleet loads. Savings are observed point estimates. The deterministic B1 comparator has no measured cost here and cannot win a worker recommendation.

## Assurance and release gates

Run `z3 qualification/routing.smt2` and expect five `unsat` results. The [abstract model](../qualification/routing.smt2) uses unique IDs, eligibility predicates and exact rational cost ranks. It checks preservation of eligible choices, policy/resource/evidence implications, baseline eligibility, savings and permutation independence by adjacent swaps. [Native tests](../tests/test_routing.ts) exercise the implementation across 128 combinations and both candidate orders. The proof covers the abstract rule. It does not establish equivalence to TypeScript, validate measurements or prove the statistical implementation.

**D remains blocked** until the gateway enforces the approved deployment before any paid probe or project disclosure. Verify separately that only an approved, successfully claimed intent can launch a worker, including concurrent replay and interruption.

**E remains blocked** until a preregistered representative evaluation demonstrates quality, paired non-inferiority, critical safety, latency and meaningful economic savings with uncertainty under an approved operating policy. Require auditable provenance, coverage across profiles, an independent holdout and an explicit opt-in. No automatic fallback.

## Future approval, replay and failure

Today [task preparation](../lib/delegation/task.ts) includes host and model in the fingerprint. Recomputing a route before checking the ledger could turn an ordinary retry into a conflict. Preserve that behavior for existing explicitly targeted jobs and use a versioned identity for routed jobs.

1. Compute an intent fingerprint from the scoped task, grants, budget, operator policy reference and task class. Exclude changing catalog snapshots, prices and the eventual recommendation. A changed scope or requested policy is a different intent.
2. Check for a matching delivery before discovery. Return its existing status or report without inference. Enforce the same identity checks during the atomic claim to handle concurrent callers. Replaying a receipt grants no permission to start new work.
3. Run offline selection. Show the decision, candidate exclusion reasons, evidence age and expected cost to the operator. Bind approval to the intent, destination, policy revision, evidence revision and expiry. A refusal or expired approval starts no worker.
4. Commit the claim and approved destination together before any paid probe. Only the successful claimant may launch. Persist the requested and served IDs, policy and evidence revisions, and decision reason codes. Keep credentials, source, prompt text and raw responses out of the receipt.
5. Recheck the approved deployment during gateway discovery before the probe or disclosure of project content. Abort on drift, policy revocation, unverified tool support or unexpected fallback. A response header is too late to authorize disclosure. Require a gateway capable of enforcing the approved destination before enabling routed execution.
6. Keep one destination for the entire task, including steering. A failed, cancelled or uncertain attempt cannot switch models or start a replacement worker. Reconcile interrupted claims using the existing ledger procedure. A different destination requires a fresh task and approval.
