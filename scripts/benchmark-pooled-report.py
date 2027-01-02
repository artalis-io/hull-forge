#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Compute pooled aggregate and per-task benchmark metrics across repeated cohorts.

Pooled efficiency metrics are computed strictly from aggregate resource totals
divided by aggregate acceptances (never averaged across per-cohort ratios).
Infrastructure-confounded runs (host sleep drift > 5s or Hull-VM over_quota)
are always retained in the operational record and explicitly separated from
clean capability comparisons.
"""
import argparse
import json
from collections import defaultdict
from pathlib import Path


def classify_failure(row: dict) -> str:
    run = row["run"]
    if run["independentlyAccepted"]:
        return "accepted"
    timing = row.get("timing") or {}
    if timing.get("sleepDetected"):
        return "host_sleep_confounded"
    err = row.get("forgeError") or ""
    if err in ("stream_io", "connect_failed", "premature_eof", "discovery_io"):
        return "transport_failure"
    ovm = row.get("oracleVm") or {}
    evm = row.get("existingVm") or {}
    vm_err = (ovm.get("stderr") or "") + "\n" + (evm.get("stderr") or "")
    if "over_quota" in vm_err:
        return "quota_refusal"
    if (ovm and not ovm.get("ok")) or (evm and not evm.get("ok")):
        return "verifier_infra_failure"
    if run["verified"] and not run["independentlyAccepted"]:
        return "independently_rejected"
    return "agent_task_failure"


def aggregate_rows(rows: list[dict]) -> dict:
    total_tasks = len(rows)
    accepted = sum(1 for r in rows if r["run"]["independentlyAccepted"])
    first_pass = sum(1 for r in rows if r.get("firstPassAccepted") or (r["run"]["independentlyAccepted"] and not (r.get("repairAttempt") or {}).get("triggered")))
    after_repair = sum(1 for r in rows if r.get("acceptedAfterRepair") or ((r.get("repairAttempt") or {}).get("triggered") and r["run"]["independentlyAccepted"]))
    failed_repair = sum(1 for r in rows if (r.get("repairAttempt") or {}).get("triggered") and not r["run"]["independentlyAccepted"])
    verified = sum(1 for r in rows if r["run"]["verified"])
    regressions = sum(1 for r in rows if r["run"]["regression"])
    total_tokens = sum(r["run"]["totalTokens"] or 0 for r in rows)
    total_wall_ms = sum(r["run"]["wallMs"] or 0 for r in rows)
    total_agent_ms = sum(r["run"]["agentWallMs"] or 0 for r in rows)
    total_verify_ms = sum(r["run"]["verificationWallMs"] or 0 for r in rows)
    total_gross_req = sum((r.get("qualificationAccounting") or {}).get("totalGrossRequests", 0) for r in rows)
    total_probe_req = sum((r.get("qualificationAccounting") or {}).get("totalProbeRequests", 0) for r in rows)
    total_net_req = sum((r.get("qualificationAccounting") or {}).get("totalTaskRequests", 0) for r in rows)

    ext_evaluated = 0
    ext_granted = 0
    ext_impl_granted = 0
    ext_repair_granted = 0
    ext_unused = 0
    ext_reclaimed = 0
    ext_succeeded = 0
    ext_inc_tokens = 0
    ext_reasons = defaultdict(int)
    tasks_with_ext = 0
    for r in rows:
        ab = r.get("adaptiveBudget") or {}
        ext_reclaimed += ab.get("reclaimedRequests", 0)
        recs = ab.get("records") or []
        task_granted = 0
        for rec in recs:
            ext_evaluated += 1
            if rec.get("granted"):
                ext_granted += 1
                task_granted += 1
                ext_impl_granted += rec.get("addedImplRequests", 0)
                ext_repair_granted += rec.get("addedRepairRequests", 0)
                ext_reasons[rec.get("signal", "unknown")] += 1
                if rec.get("outcome") == "unused":
                    ext_unused += 1
                else:
                    ext_inc_tokens += rec.get("incrementalTokens") or 0
                    if r["run"]["independentlyAccepted"]:
                        ext_succeeded += 1
        if task_granted > 0:
            tasks_with_ext += 1

    used_ext = max(0, ext_granted - ext_unused)
    wall_list = sorted(r["run"]["wallMs"] or 0 for r in rows)
    p50_wall = wall_list[len(wall_list) // 2] if wall_list else 0
    p95_wall = wall_list[min(len(wall_list) - 1, int(0.95 * (len(wall_list) - 1)))] if wall_list else 0

    taxonomy = defaultdict(int)
    for r in rows:
        taxonomy[classify_failure(r)] += 1

    per_task = defaultdict(lambda: {"runs": 0, "accepted": 0, "firstPass": 0, "afterRepair": 0, "failedRepair": 0, "verified": 0, "regressions": 0, "tokens": 0, "wallMs": 0, "extensions": 0, "unusedExtensions": 0})
    for r in rows:
        t = per_task[r["taskId"]]
        t["runs"] += 1
        t["accepted"] += int(bool(r["run"]["independentlyAccepted"]))
        t["firstPass"] += int(bool(r.get("firstPassAccepted") or (r["run"]["independentlyAccepted"] and not (r.get("repairAttempt") or {}).get("triggered"))))
        t["afterRepair"] += int(bool(r.get("acceptedAfterRepair") or ((r.get("repairAttempt") or {}).get("triggered") and r["run"]["independentlyAccepted"])))
        t["failedRepair"] += int(bool((r.get("repairAttempt") or {}).get("triggered") and not r["run"]["independentlyAccepted"]))
        t["verified"] += int(bool(r["run"]["verified"]))
        t["regressions"] += int(bool(r["run"]["regression"]))
        t["tokens"] += r["run"]["totalTokens"] or 0
        t["wallMs"] += r["run"]["wallMs"] or 0
        t["extensions"] += (r.get("adaptiveBudget") or {}).get("extensionsGranted", 0)
        t["unusedExtensions"] += (r.get("adaptiveBudget") or {}).get("unusedGrants", 0)

    return {
        "tasks": total_tasks,
        "independentlyAccepted": accepted,
        "acceptanceRatePct": round(100 * accepted / total_tasks, 2) if total_tasks else 0.0,
        "firstPassAccepted": first_pass,
        "acceptedAfterRepair": after_repair,
        "failedRepair": failed_repair,
        "verifiedTasks": verified,
        "verifiedRegressions": regressions,
        "verifiedRegressionRatePct": round(100 * regressions / verified, 2) if verified else None,
        "totalTokens": total_tokens,
        "pooledTokensPerAccepted": round(total_tokens / accepted, 1) if accepted else None,
        "acceptedPerMillionTokens": round(accepted * 1_000_000 / total_tokens, 2) if total_tokens else None,
        "totalWallMs": total_wall_ms,
        "totalAgentWallMs": total_agent_ms,
        "totalVerificationWallMs": total_verify_ms,
        "verificationOverheadPct": round(100 * total_verify_ms / total_wall_ms, 2) if total_wall_ms else 0.0,
        "p50WallMs": p50_wall,
        "p95WallMs": p95_wall,
        "pooledWallMsPerAccepted": round(total_wall_ms / accepted, 1) if accepted else None,
        "acceptedPerHour": round(accepted * 3_600_000 / total_wall_ms, 2) if total_wall_ms else None,
        "grossRequests": total_gross_req,
        "probeRequests": total_probe_req,
        "netInferenceRequests": total_net_req,
        "tasksWithExtension": tasks_with_ext,
        "extensionsEvaluated": ext_evaluated,
        "extensionsGranted": ext_granted,
        "implExtensionsGranted": ext_impl_granted,
        "repairExtensionsGranted": ext_repair_granted,
        "unusedGrants": ext_unused,
        "reclaimedRequests": ext_reclaimed,
        "extensionReasons": dict(ext_reasons),
        "incrementalTokensPerUsedExtension": round(ext_inc_tokens / used_ext, 1) if used_ext else None,
        "extensionSuccessRatePct": round(100 * ext_succeeded / used_ext, 2) if used_ext else None,
        "failureTaxonomy": dict(taxonomy),
        "perTask": {k: dict(v) for k, v in sorted(per_task.items())},
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--arm", action="append", required=True, help="LABEL=DIR1,DIR2,...")
    ap.add_argument("--out", type=Path, default=None)
    args = ap.parse_args()

    report = {"arms": {}}
    for item in args.arm:
        label, dirs_str = item.split("=", 1)
        dirs = [Path(p) for p in dirs_str.split(",") if p]
        all_rows = []
        clean_rows = []
        excluded = []
        for d in dirs:
            rows = json.loads((d / "details.json").read_text(encoding="utf-8"))
            all_rows.extend(rows)
            for r in rows:
                cat = classify_failure(r)
                if cat in ("host_sleep_confounded", "quota_refusal"):
                    excluded.append({"dir": d.name, "taskId": r["taskId"], "reason": cat})
                else:
                    clean_rows.append(r)
        report["arms"][label] = {
            "cohortDirs": [d.name for d in dirs],
            "operationalAll": aggregate_rows(all_rows),
            "cleanCapability": aggregate_rows(clean_rows),
            "excludedInfraRuns": excluded,
        }

    text = json.dumps(report, indent=2) + "\n"
    if args.out:
        args.out.write_text(text, encoding="utf-8")
    print(text)


if __name__ == "__main__":
    main()
