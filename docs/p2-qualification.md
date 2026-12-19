# P2 · native Herding Sparks qualification

19 December 2026 · branch `feat/p2-herding-sparks` · Hull 0.30.3

**Qualified scope.** A relocated standalone Forge executable completed a real authorized read, tool-result continuation and second turn on all three clients. Only one served family was available. There is no isolated workspace or general coding-agent qualification here.

## Baseline and implementation

Before P2 changes, the 36-file [P1 pilot](p1-qualification.md) was preserved on feat/p1-headless as signed commit `a4036d2ad26e5c3d64ef27a3b1535f6cf6b7c3fc`. Its tree `811d0a9845535fbee57149c99ecae3901d11b3b1` matched the pre-commit index. Git verified the existing EdDSA signing key `3D441DD7D59720F49CEC8E34F0F8DBD206844EC1`. No identity or signing override.

The [outbound manifest](../qualification/herding.ts.in) adds a single operator-selected host and Hull HTTP/SSE modules. [Live driver](../lib/live.ts) reads the secret from stdin. [Provider](../lib/providers/herding.ts) performs authenticated discovery, capability probes, error classification and streaming. The shared agent uses a selected model and optional budget overrides. Only the dispatcher can approve and execute the fixture read. The offline executable retains its original manifest. No VM, process grant, additional runtime or persistence layer was added.

See the [protocol matrix](herding-sparks-integration.md#p2-compatibility), [psi comparison](upstream-parity-matrix.md#p2-comparisons), [runtime limits](hull-runtime-gaps.md#p2-disposition) and [workspace protocol proposal](hull-vm-workspace-proposal.md).

## Native qualification

| Client and OS | P1 controls on P2 tree | Outbound profile | Executable bytes |
|---|---|---|---:|
| Apple M1 Max, macOS 26.6.2 ARM64 | 27/27, SSE 1/1, smoke pass | 12/12, empty key refused | 5,147,080 |
| Cortex-X925, Ubuntu 24.04.5 ARM64, 7.0.0-1024-nvidia | same | same | 5,770,008 |
| Threadripper 9980X, Pop!_OS 24.04 x86-64, 7.2.15-76070215-generic | same | same | 5,533,536 |

The signed P1 archive also passed the 27 controls, separate SSE suite and smoke script on both native Linux hosts. Landlock was enabled and active. Neither sandbox was relaxed. Smoke compares the normalized source and relocated executable traces with the approved fixture, then checks denial, changed content and interruption. macOS additionally passed strict TypeScript checking of the staged profile and eight independent psi cases at `6ff49a026dac702227338a3983e4b0e8b4971fd6`. See [environment investigation](build-environments.md) for the separate nested build issue.

The following SHA-256 digests identify the live executables in table order. Use signed P2 commit `f4a01032d51fe4ab1b8b7f14e81efd73f66d672c` to reproduce the original macOS build. Later SPDX source comments change the executable digest.

```text
c2e5f0d4b7e89d03e30bf0751566f8b5e6ab5825dfd45949fcc4b5950a4523fc
c9e54c4461ec33c6c3423507d2dc00f318b771f2c22205b06ead7b514f36e2e9
88040d7b4ffe6b5f76059f92b2a4a3b7b484a68ae2468308af395b43499c307d
```

## Model comparison and live scoring

Fleet host `api.sparks.artalis.io` reported a local route to node-2 (NVIDIA GB10), including fallback from a draining node. Both `hs-chat` and `qwen38-flash-fp4l-sm121-tp1` resolved to the same Qwen deployment. The former initiated the read, the latter answered from retained history. Each passed its own echo probe. There is no second family in this catalog. No cross-family conclusion, automatic routing or cloud qualification follows. Discovered serving window 163840, physical context 262144, prompt limit 131072, completion limit 32768, two concurrent streams and queue four. These are run observations.

Complete emitted event streams are under [macOS](evidence/p2/macos-arm64/), [Linux ARM64](evidence/p2/linux-arm64/) and [Linux x86-64](evidence/p2/linux-x86_64/). They retain synthetic prompts, responses, operations and opaque correlation IDs. Account identity, credential headers and hidden reasoning text are excluded. They are application traces, not raw network captures.

| Trace stem | Independent criterion | Observation |
|---|---|---|
| interpret | Compare returned tool content with [59-byte source](../qualification/source.txt). Compute 6×7+4 and 8×7+4 independently | All three returned 46 then 60 with one approved read, three agent requests and two probes |
| sequential | Two separate single-call responses, identical source in both results | All three passed and answered SAME |
| multiple | Exactly two calls in one response and identical source | macOS and x86-64 passed. [ARM64](evidence/p2/linux-arm64/multiple.jsonl) requested one then two. All three reads had session authority. The model failed the requested count despite answering SAME |
| denial | Denied operation with zero starts, then DENIED | All three passed |
| error | Empty fixture directory, one failed read with fixture_unavailable and answer 9+3 | All three returned 12 without repeating the read |
| context | Local ceiling 64, discovery allowed, no inference or dispatch | All three failed closed with context_exhausted, exit 1 |
| short | Limit four completion tokens | macOS length termination and output_exhausted, exit 1 |
| deadline and recover | Stop an active stream after 2400 ms. Explicitly begin a fresh unrelated request for 7+4 | All three cancelled with exit 124 then returned 11. No resume or replay |
| sigint | Signal after first delta | macOS cancelled, exit 130 |

## Cancellation and recovery

[Gateway observations](evidence/p2/gateway.jsonl) are restricted journal projections, matched by time window, service and disconnect status. No shared unique request ID was available. Cross-host clock offsets affect the estimates. All four showed HTTP 499, client_disconnected, partial accounting and a release timestamp. This establishes evidence of admission release. The exact GPU stop time is unknown.

| Trigger | Client trigger epoch ms | Completion frames at gateway | Approximate release delay ms |
|---|---:|---:|---:|
| macOS SIGINT | 1797696024701 | 14 | 134 |
| macOS deadline | 1797696073411 | 19 | 547 |
| ARM64 deadline | 1797696079837 | 23 | 66 |
| x86-64 deadline | 1797696123434 | 28 | 40 |

SIGINT was sent about 450 ms after observing first_delta. External monotonic signal-to-exit time was 2.28 ms. All four client cancellation transitions completed within the same recorded millisecond as the trigger. Timers fired at 2401, 2404 and 2413 ms respectively. Pre-header cancellation can only detach the caller and dispose of a late handle. Mid-tool interruption was exercised with a controllable backend. A synchronous fixture read cannot reliably be interrupted mid-syscall.

The [injected suite](../qualification/test_herding.ts.in) exercises text fragmentation, malformed and incomplete streams, provider rejection, pre-header and mid-body loss, queue refusal and interrupted execution. No external outage was induced. Only explicitly transient, pre-output failures are eligible for at most two retries per inference round with 1 and 2 second backoff and Retry-After up to 60 seconds. The live adapter treats ambiguous transport failures as terminal. No interrupted tool is automatically retried. There are at most 16 turns, 12 rounds and eight calls per turn, four calls per dispatch group. Default per-request output is 512, configurable to 4096 subject to discovered limits and independent frame caps. Default session deadline is 180 seconds, maximum 600, starting after secret input. HTTP header, idle and lifetime limits are 20, 30 and 120 seconds. Input accounting estimates JSON length divided by four plus margin, using measured usage where compatible. The gateway makes final admission decisions.

## Performance

Single interpret session per client, with overlapping clients possible. Durations in milliseconds. [All trials and RSS in bytes](evidence/p2/performance.csv). These are observations under variable inference load.

| Client | Total | Discovery | Probes | Agent HTTP | First token | First call | Tokens in/out | Generation tok/s | Local residual | Peak RSS bytes |
|---|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|
| macOS | 15688 | 835 | 10620 | 4231 | 290 | 2143 | 1204/118 | 36.73 | 2 | 22888448 |
| Linux ARM64 | 8234 | 710 | 4282 | 3233 | 387 | 1625 | 1204/103 | 44.86 | 9 | 9388032 |
| Linux x86-64 | 11374 | 1063 | 6825 | 3468 | 310 | 1561 | 1204/121 | 49.37 | 18 | 9666560 |

Use monotonic ms. Sum preparing at attempt zero to discovery, then inference_start to inference_close separately for probes and agent. HTTP includes network, admission, inference and local consumption. First token means the first nonempty delta including reasoning. First complete call means the validated assistant message after terminal framing. Both start at the first agent inference_start. Aggregate generation rate divides summed completion tokens less one per measured round by summed positive first_delta to model_finish intervals in seconds. Chunk batching limits precision. Probe tokens were 632/305, 632/130 and 632/219 respectively. CSV token columns sum reported usage only. Zero with interrupted streams means no reported usage.

Dispatch from proposed to started and execution from started to completed both measured 0 ms in the three interpret trials, below timer resolution. Local residual subtracts discovery, all HTTP and tool execution intervals from elapsed session time. It includes orchestration, dispatch, scheduling and logging. RSS uses system time -l bytes or -v KiB multiplied by 1024. SIGINT RSS was not captured.

## Reproduction

Run in a trusted checkout on a supported native host. Use a protected key file and an operator-approved HTTPS host. The [live script](../qualification/live.sh) stages a fresh copy of the binary and only synthetic data. Each invocation can incur inference charges. Verify the recorded model IDs against discovery before repeating interpret. Other scenarios use the trace stems above. For sigint send Ctrl-C during generation.

```sh
hull test .
sh qualification/sse.sh
sh qualification/smoke.sh
sh qualification/herding.sh
sh qualification/psi.sh "$PINNED_PSI_CHECKOUT"
export HSCLI_API_HOST
./forge-hs --hs --models < "$KEY_FILE"
sh qualification/live.sh interpret < "$KEY_FILE" > interpret.jsonl 2> interpret.time
```

For remote qualification the trusted hosts received the key through SSH stdin only. No host-local key installation was required. Keep real user transcripts private. Further qualification needs another model family, native pre-header abort and controlled interrupted network trials.
