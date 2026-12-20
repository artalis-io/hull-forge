# Matched supervisor benchmark

20 December 2026 · macOS ARM64 · Hull 0.30.3 · Herding Sparks `qwen38-flash-fp4l-sm121-tp1`

**Use the symbol index first for simple location tasks. Keep seeded reviews with the supervisor pending further investigation.** Both arms passed seven of nine tasks. The assisted arm gained two location answers and lost two reviews. This sample cannot establish quality equivalence or justify automatic delegation.

| Task | Direct accepted | Assisted accepted | Direct tokens | Assisted supervisor | Assisted worker | Direct time | Assisted time |
|---|---:|---:|---:|---:|---:|---:|---:|
| B1 exact source spans | 1/3 | 3/3 | 2,186 | 0 | 0 | 49.445 s | 0.368 s |
| B2 Hull runtime facts | 3/3 | 3/3 | 573 | 657 | 0 | 8.290 s | 10.325 s |
| B3 seeded review | 3/3 | 1/3 | 1,067 | 0 | 2,139 | 16.397 s | 37.859 s |
| **Total** | **7/9** | **7/9** | **3,826** | **657** | **2,139** | **74.132 s** | **48.552 s** |

Supervisor use fell 82.8%, exceeding the proposed 50% target in this sample. Including the worker, token use fell 26.9% to 2,796. Total tokens per accepted task fell from 546.6 to 399.4. Summed step time fell 34.5%. These are observed measurements for one model and nine small tasks. Equal token weights do not measure cash cost or accelerator usage.

## Protocol and limitations

The [driver](../qualification/supervisor-benchmark.py) alternated the first arm across the [nine synthetic fixtures](../qualification/routing_cases.py). Both arms used a fresh workflow step and the same expected answers. Qwen represented the supervisor and also served as the explicit worker. This tests the execution paths on one model. It gives no direct evidence for GPT or Claude.

The direct arm asked Qwen for each answer. A Python supervisor chose a fixed assisted strategy by phase. B1 used Forge's lexical index, B2 repeated the supervisor request and B3 sent one read-only file to a separate worker with no tools. The worker had a 2,048-token total budget, a single request and a 45-second deadline. Both model paths had a 1,024-token generation cap. The coordinator used no inference to plan, read evidence or check the oracle. A model doing those jobs would have additional costs. Step times include process startup, discovery, network and local coordination. No latency isolation or load matching was attempted.

B1 and B3 returned 703 and 1,608 bytes of evidence respectively across three steps each, within the 2,048-byte limit per step. These historical measurements predate provenance labels and disclosure logging. The current B1 responses add 42 bytes each for origin and label, bringing the same three responses to 829 bytes. Fresh runs also include local receipt processing time. No source body or generated answer is stored in the [measurement file](evidence/supervisor-2026-12-20.jsonl). The two direct losses were `ping` and `readRow`. The two delegated losses were `boundary` and `upper`. Both seeded defects failed the end-to-end oracle. The delegated path required a JSON array encoded in the worker summary string. This run cannot distinguish formatting failures from incorrect findings. Subsequent runs label invalid JSON summaries and truncated output separately.

An earlier attempt stopped on the first delegated review with `output_exhausted` because its default cap was 512. The complete comparison restarted from scratch after aligning the caps. Totals exclude that incomplete attempt and its inference spending.

## Reproduce

Run `python3 qualification/supervisor-benchmark.py --verify` to check the published pairings, aggregate arithmetic and evidence limits offline. The following separate live trial requires an operator-approved fleet host exported in `HSCLI_API_HOST` and an authorized key file. It incurs inference usage.

```sh
./qualification/herding.sh
sh qualification/supervise.sh
python3 qualification/supervisor-benchmark.py --synthetic < "$KEY_FILE"
```

Model sampling, fleet load and latency can change results. The driver creates a private temporary SQLite database and removes it on exit. CI only verifies recorded metrics and uses simulated streams.

## Follow-up review diagnostics

On 20 December 2026 the [attribution profile](../qualification/review-attribution.ts.in) reran the three single-file Qwen reviews at two output limits. Each request used the same fixed prompt, one read-only file, no tools, one request and a 45-second deadline. Total token allowances were 2,048 and 3,072 respectively. The expected labels stayed outside the worker request. The diagnostic decoded findings in the raw response and again after the same compact summary function used by delegation. Only grades, usage and request metadata were retained in the [six observations](evidence/review-attribution-2026-12-20.jsonl).

| Case | 1,024 output tokens | 2,048 output tokens |
|---|---|---|
| Lower boundary | Output exhausted, no final answer | Invalid findings format before and after |
| Upper boundary | Output exhausted, no final answer | Exact before and after |
| Clean control | Exact before and after | Exact before and after |

All four completed responses had zero omitted files, no summary truncation and the same grade at both stages. The invalid response contained a string that did not decode to the required array of findings. The diagnostic does not establish whether the underlying reasoning was correct. It also cannot attribute the original two losses retrospectively. The original worker totals of 791 and 872 tokens were each below the 1,024 output ceiling. These are new samples, and the change in outcome cannot be attributed solely to the cap.

Use `sh qualification/review-attribution.sh --synthetic < "$KEY_FILE"` or `--extended` with an approved `HSCLI_API_HOST` to repeat either live diagnostic. Each performs three fresh inferences. Keep this evidence separate from the matched benchmark.

## Disclosure and cost

See [disclosure measurements and controls](disclosure.md) for the offline request-boundary test. Applying an illustrative 10:1 supervisor-to-worker token price to the original observations gives 38,260 direct units versus 8,709 assisted units, a 77.2% reduction. This assumes identical token counts across providers and ignores caching, fixed infrastructure and input/output rate differences. No frontier inference has been measured.

## Typed review follow-up

Two separate Qwen samples on 20 December 2026 used `--task-class review`, a 2,048-token output ceiling, 3,072 total tokens, one request, a 45-second deadline and one read-only file per task. The [driver](../qualification/typed-review.py) held the oracle outside each request. It evaluated the exact finding codes after structural validation and persisted an independent workflow verdict. Both samples used the same request-body digests per task.

| Synthetic case | First sample | Diagnostic repeat |
|---|---|---|
| Lower boundary | Complete, rejected | Complete, accepted |
| Upper boundary | Complete, rejected | Complete, accepted |
| Clean control | Complete, accepted | Complete, accepted |

All six reports completed. The [first sample](evidence/typed-review-2026-12-20.jsonl) passed 1/3. Its records do not distinguish an absent finding from a wrong code. The [diagnostic repeat](evidence/typed-review-diagnostic-2026-12-20.jsonl) passed 3/3 and recorded counts for missing, unexpected and unrecognized codes. No raw answer was retained. The change in grades for identical serialized requests argues for a larger independent corpus. These repeated tasks do not qualify automatic review delegation.

To reproduce, build the supervisor profile and run `python3 qualification/typed-review.py --synthetic < "$KEY_FILE"` with an operator-approved fleet host exported in `HSCLI_API_HOST`. This makes three fresh live requests.
