# Controlled Qwen 3.8 27B NVFP4 Deployment & Evaluation Plan (`rtx-85b4`)

## 1. Verified Pre-Deployment Audit (`rtx-85b4`, 2027-01-01)

- **Hardware availability**: 2× NVIDIA RTX PRO 6000 Blackwell Max-Q (`97,887 MiB` VRAM each), **0% GPU utilization**, **0 active compute processes**, `452 GiB` host RAM free. Target allocation: **GPU 0 only**.
- **Model artifact provenance**: `safetensors/qwen3_8/27b/nvfp4/main` (`unsloth/Qwen3.8-27B-NVFP4`, pinned revision `f0b7c9e722f5565102fff8481c99e4d86ae099c7`, 11/11 files digest-matched, `21.9 GB`).
  - `model.toml` SHA-256: `d4e7f63ce40664f81d3e3dcf75c4a301da40dec8c5157a771467ede63a164b02`
  - `files.tsv` SHA-256: `e39b0399e681fcda54660b049de1f8c8d219e95b0a5c9f8a203b98a3052fa009`
- **Installed vLLM runtimes on `rtx-85b4`**:
  - `vllm-0.29.0+cp312+manylinux_2_28_x86_64+cu13+wheelset-00217df2eafa` (pinned by existing `qwen38-27b-nvfp4-sm120-tp1.json`)
  - `vllm-0.31.1rc1.dev376+g5555a2d8f+cp312+linux_x86_64+cu13+wheelset-1198e37837d0`
- **Existing gateway state on `rtx-85b4`**:
  - `cloudflared.service`: active, tunneled for `https://rtx-85b4-api.herdingsparks.ai` -> `http://127.0.0.1:8780`.
  - `hs-gateway.service`: currently `inactive`, `disabled at boot`, `API hostname: (none: loopback-only)`, `/etc/herding-sparks/gateway/` empty.
  - Installed policy tree on `rtx-85b4` (`2026-12-14`) predates `policy/gateway/evaluation.json` and `policy/gateway/tool-choice/`.
- **Spark deployments & Control Mac**: `spark-3eb0` and `spark-7468` Mistral deployments remain completely undisturbed; no large models are deployed on `control-mac`.

## 2. Required Signed `herdingsparks/herding-sparks` Policy Changes

Because `hs-infer` intentionally refuses arbitrary passthrough vLLM flags, deploying ordinary-inference Qwen 3.8 27B with Forge-compatible tool calling requires two signed policy additions in `herdingsparks/herding-sparks` (deployed to `rtx-85b4` via standard Herding Sparks release):

### 2.1 Ordinary-Inference Tool-Calling Recipe (`policy/infer/recipes/qwen38-27b-nvfp4-sm120-tp1-ordinary.json`)

Explicitly **omits** `--speculative-config` (ordinary inference only):

```json
{
  "schema_version": 1,
  "name": "qwen38-27b-nvfp4-sm120-tp1-ordinary",
  "backend": "vllm",
  "runtime_id": "vllm-0.29.0+cp312+manylinux_2_28_x86_64+cu13+wheelset-00217df2eafa",
  "model": {
    "ref": "safetensors/qwen3_8/27b/nvfp4/main",
    "declaration_sha256": {
      "model.toml": "d4e7f63ce40664f81d3e3dcf75c4a301da40dec8c5157a771467ede63a164b02",
      "files.tsv": "e39b0399e681fcda54660b049de1f8c8d219e95b0a5c9f8a203b98a3052fa009"
    }
  },
  "source": "Controlled Forge standalone ordinary-inference evaluation on rtx-pro-6000-x2 GPU 0 (no speculative config); tool-call and reasoning parsers aligned with Qwen 3.8 vLLM recipes.",
  "qualified_on": [
    "rtx-pro-6000-x2"
  ],
  "max_model_len": 32768,
  "memory_gib": 80,
  "args": [
    "--enable-auto-tool-choice",
    "--tool-call-parser",
    "qwen3_xml",
    "--reasoning-parser",
    "qwen3",
    "--enable-prompt-tokens-details",
    "--enable-per-request-metrics"
  ],
  "env": {}
}
```

### 2.2 Scoped `evaluation` Principal Policy (`policy/gateway/evaluation.json`)

Add only `"qwen38-27b-nvfp4-sm120-tp1-ordinary"` to `"services"` without broadening concurrency, token, or queue limits:

```json
{
  "schema_version": 1,
  "name": "evaluation",
  "services": [
    "mistral5-nano-e32-sm121-tp1",
    "qwen38-27b-nvfp4-sm120-tp1-ordinary"
  ],
  "max_concurrent_streams": 4,
  "max_tokens": 32768,
  "queue": 2
}
```

*(Optional after service creation & live `required_single` verification: add `policy/gateway/tool-choice/qwen38-27b-nvfp4-sm120-tp1-ordinary.json` pinned to the exact `definition_sha256` from `hs-infer inspect` so `--required-final-tool` matches the Mistral harness profile.)*

## 3. Exact Privileged Operator Commands (After Signed Recipe Release)

### 3.1 Scoped Evaluation Credential Renewal & Secure Import (Least Privilege)

Run interactively by operator; plaintext secret is NEVER logged or committed, and the exported hash record uses a `0600` temp file cleaned up immediately:

```sh
# 1. On spark-3eb0: renew scoped evaluation key under existing policy
sudo hs-gateway key create --expires 2027-01-15 evaluation
# Save the printed bearer token strictly in ~/.local/state/hscli-mistral-eval/api-key (mode 0600) on control-mac.

# 2. Export hash-only record securely (never contains plaintext secret) and import on spark-7468 & rtx-85b4
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
chmod 600 "$tmp"
sudo hs-gateway key export <NEW_KEY_ID> > "$tmp"
ssh spark-7468 "sudo hs-gateway key import" < "$tmp"
ssh rtx-85b4   "sudo hs-gateway key import" < "$tmp"
rm -f "$tmp"
```

### 3.2 Controlled Single-GPU Service Creation & Gateway Enablement (`rtx-85b4`)

First record prior gateway state so rollback restores only what this deployment changed:

```sh
# On rtx-85b4: verify GPU 0 is still idle & record prior gateway state
nvidia-smi --query-gpu=index,utilization.gpu,memory.used --format=csv
hs-gateway status || true
hs-gateway ingress show || true

# Create & start Qwen 3.8 27B ordinary on GPU 0 only
sudo hs-infer create qwen38-27b-nvfp4-sm120-tp1-ordinary \
  --recipe qwen38-27b-nvfp4-sm120-tp1-ordinary \
  --gpus 0 --port 8088
sudo hs-infer verify qwen38-27b-nvfp4-sm120-tp1-ordinary --json
sudo hs-infer start qwen38-27b-nvfp4-sm120-tp1-ordinary
sudo hs-infer health qwen38-27b-nvfp4-sm120-tp1-ordinary --json

# Record exact deployment provenance (confirm NO --speculative-config in args!)
hs-infer inspect qwen38-27b-nvfp4-sm120-tp1-ordinary --json

# Configure gateway only if currently unconfigured (confirmed loopback-only & inactive on 2027-01-01)
sudo hs-gateway ingress set rtx-85b4-api.herdingsparks.ai
sudo systemctl start hs-gateway.service
hs-gateway status
```

*(Note: using `systemctl start` rather than `enable` ensures `hs-gateway.service` does not persist across reboots unless explicitly promoted later.)*

### 3.3 Precise Non-Destructive Rollback (`rtx-85b4`)

Stop/remove ONLY the Qwen 27B evaluation service; touch `hs-gateway` ONLY if no other routable service or workload is using it:

```sh
# On rtx-85b4:
sudo hs-infer stop qwen38-27b-nvfp4-sm120-tp1-ordinary
sudo hs-infer remove qwen38-27b-nvfp4-sm120-tp1-ordinary
# Check whether any other service relies on hs-gateway before stopping/clearing ingress:
hs-infer list --json
# If no other active service requires hs-gateway (matching the 2027-01-01 pre-deployment baseline):
sudo systemctl stop hs-gateway.service
sudo hs-gateway ingress clear
```

## 4. Standalone Qwen 3.8 27B Benchmark Commands (Section 8)

Once `https://rtx-85b4-api.herdingsparks.ai/v1/models` advertises `qwen38-27b-nvfp4-sm120-tp1-ordinary` and `hs-infer inspect` confirms zero `--speculative-config`:

1. **Constrained baseline (`control-4x8`)**:
   ```sh
   python3 scripts/benchmark-cohort.py \
     --forge-bin "$FORGE_BIN" --api-key "$EVAL_KEY" \
     --host rtx-85b4-api.herdingsparks.ai --model qwen38-27b-nvfp4-sm120-tp1-ordinary \
     --inference-mode ordinary --stream-life 240 --timeout 240 \
     --session-mode live-stdio --repair-profile none \
     --arm qwen27b-ordinary-4x8-r1 --out-dir "$OUT/qwen27b-A"
   ```
2. **Bounded single-session repair (`reserved-3+1` & `extended-4+2`)**:
   ```sh
   python3 scripts/benchmark-cohort.py \
     --forge-bin "$FORGE_BIN" --api-key "$EVAL_KEY" \
     --host rtx-85b4-api.herdingsparks.ai --model qwen38-27b-nvfp4-sm120-tp1-ordinary \
     --inference-mode ordinary --stream-life 240 --timeout 240 \
     --session-mode live-stdio --repair-profile reserved-3+1 \
     --arm qwen27b-ordinary-3p1-r1 --out-dir "$OUT/qwen27b-B"
   python3 scripts/benchmark-cohort.py \
     --forge-bin "$FORGE_BIN" --api-key "$EVAL_KEY" \
     --host rtx-85b4-api.herdingsparks.ai --model qwen38-27b-nvfp4-sm120-tp1-ordinary \
     --inference-mode ordinary --stream-life 240 --timeout 240 \
     --session-mode live-stdio --repair-profile extended-4+2 \
     --arm qwen27b-ordinary-4p2-r1 --out-dir "$OUT/qwen27b-C"
   ```
3. Repeat comparable Mistral control (`mistral5-nano-e32-sm121-tp1`, recording exact MTP deployment provenance) under the same `live-stdio` harness; keep speculative Qwen separate; hold Flash Next and supervisor-worker arms until initial standalone cross-model baselines are complete; keep `benchmarks/forge-v1/heldout.json` untouched until a candidate shows repeatable development improvement.
