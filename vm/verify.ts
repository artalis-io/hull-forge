// SPDX-License-Identifier: AGPL-3.0-or-later
// Isolated VM5 verification driver. Socket-only Hull-VM transport + SQLite durable ledger.
// No provider, external hosts, shell, or checkout access.
import { app } from "hull:app";
import { crypto } from "hull:crypto";
import { db } from "hull:db";
import { check } from "../lib/protocol/fault.ts";
import { Stop } from "../lib/protocol/cancel.ts";
import { verifyJob } from "../lib/verification/development.ts";
import { Jobs, preflight, jobBody } from "../lib/hullvm/client.ts";
import type { Plan } from "../lib/hullvm/client.ts";
import { guestJobs } from "../lib/hullvm/adapter.ts";
import { artifact, events, output } from "../lib/hullvm/observe.ts";
import { sqliteVmLedger } from "../lib/hullvm/ledger.ts";
import { extractGuestDiagnostic } from "../lib/hullvm/diagnostics.ts";
import { canonical, count, doc, profile, sha } from "../lib/hullvm/wire.ts";
import type { Doc } from "../lib/hullvm/wire.ts";
import { mac, linux, systemRunner } from "./transport.ts";

app.manifest({
    modules: ["hull/http-client@1", "hull/crypto@1", "hull/encoding@1", "hull/db@1"],
    http: { unixSockets: ["/private/var/lib/hull-vm/run/runner.sock", "/run/hull-vm/runner.sock"] }
});

// Qualified Hull-VM #72 (0002a4c / merged 2bda1b5, release run 52852374421) build-rootfs.ext4 pins.
// Preserve fail-closed unqualified_image verification; never accept unpinned digests.
const images: Record<string, string> = {
    mac: "1d3f036f89f194a4ab13ba33dfb010d791d773bef206a5b800fdf2770fb82393",
    "linux-x86_64": "f882d24bb35932616c67955c7fe3daac3b506c1df30bccc3e69aa6a028b95326",
    "linux-aarch64": "1d3f036f89f194a4ab13ba33dfb010d791d773bef206a5b800fdf2770fb82393"
};

app.main(async ctx => {
    // Args: <command:test|build> <stagedDir> <treeSha> <overlaySha> <nonce> <platform>
    const [command, stagedDir, tree, overlay, nonce, platform] = ctx.args;
    check((command === "test" || command === "build") &&
        typeof stagedDir === "string" && stagedDir.startsWith("/") && !/\.\./.test(stagedDir) &&
        /^[a-f0-9]{64}$/.test(tree) && /^[a-f0-9]{64}$/.test(overlay) &&
        /^[a-f0-9]{32}$/.test(nonce) && Object.hasOwn(images, platform), "invalid_vm5_args");

    if (platform !== "mac") {
        check(!stagedDir.startsWith("/tmp/") && !stagedDir.startsWith("/var/tmp/"), "linux_private_tmp_refused");
    }

    const open = systemRunner(platform === "mac" ? mac : linux);
    const image = images[platform];
    const client = new Jobs(open);
    const ledger = sqliteVmLedger(db.default());

    const capabilities = await client.capabilities();
    check(doc(capabilities.host).backend === (platform === "mac" ? "vz" : "firecracker"), "wrong_backend");

    const limits = {
        wall_ms: 120000,
        stdout_bytes: 262144,
        stderr_bytes: 262144,
        mem_mib: 2048,
        vcpus: 2,
        disk_mib: 1024,
        export_bytes: 67108864
    };
    preflight(capabilities, image, limits);

    const start = Date.now();
    const stageOp = nonce + "-stage";
    const op = nonce + "-job";
    const cancelOp = nonce + "-cancel";
    const deleteOp = nonce + "-delete";

    const input = await client.input(stageOp, stagedDir, limits, tree, false);
    const stageMs = Date.now() - start;

    const plan: Plan = {
        input,
        limits,
        command,
        exports: command === "build" ? ["app"] : []
    };
    const recipe = sha(canonical(plan));
    const fields = {
        operation: op, workspace: input, tree, overlay, recipe,
        policy: profile, toolchain: image, expires: start + 120000, expected: ["vm5-oracle"]
    };
    const intent = sha(canonical({ ...fields, body: jobBody(op, plan) }));
    const prepared = { ...fields, intent };

    // Persist canonical intent in SQLite before any runner job mutation.
    ledger.plan({ prepared, plan, stageOp, cancelOp, deleteOp });

    const grant = crypto.randomToken(32);
    const adapter = guestJobs(client, prepared, plan, (g, key) => {
        if (g !== grant || key !== intent) return false;
        ledger.claim(op, intent);
        return true;
    }, cancelOp);

    const submitted = await verifyJob(adapter.backend, prepared, () => fields, new Stop(), { kind: "start", grant });
    const id = await adapter.admitted();
    check(id && submitted.outcome === "running", "admission_uncertain");
    ledger.admit(op, intent, id);

    let cursor = { after: 0, stdout: 0, stderr: 0 };
    let end: Doc | undefined;
    while (!end && Date.now() - start < 180000) {
        const page = await events(client, id, cursor, 15000);
        cursor = page.next;
        end = page.end;
    }
    check(end, "observation_timeout");
    const last = end;

    let stdout = "", stderr = "";
    let exported: Doc | undefined;
    let passed = false;
    let statusDoc: Doc = {};
    const cleanup = await adapter.finish(deleteOp, async status => {
        statusDoc = status;
        check(status.final_seq === cursor.after && status.state === last.outcome &&
            status.exit_code === last.exit_code && status.signal === last.signal &&
            status.recovered === last.recovered && status.reason === last.reason, "end_mismatch");
        stdout = await output(client, id, "stdout", status);
        stderr = await output(client, id, "stderr", status);
        check(cursor.stdout === stdout.length && cursor.stderr === stderr.length, "stream_mismatch");
        if (command === "build") {
            const artifacts = Array.isArray(status.artifacts) ? status.artifacts : [];
            if (status.state === "exited" && status.exit_code === 0 && artifacts.length > 0) {
                exported = await artifact(open, id, "app", doc(artifacts[0]));
                passed = count(exported.bytes) > 0;
            }
        } else {
            const summary = stdout.match(/^\s*(\d+)\/(\d+) tests passed\s*$/m);
            passed = status.state === "exited" && status.exit_code === 0 &&
                !!summary && Number(summary[1]) > 0 && summary[1] === summary[2] &&
                !/^\s*FAIL\b/m.test(stdout);
        }
        return [{ id: "vm5-oracle", passed }];
    });

    const final = await verifyJob(adapter.backend, prepared, () => fields, new Stop(), { kind: "observe" });
    const tr = doc(last.truncated);
    const diagnostic = extractGuestDiagnostic({
        operation: op, tree, overlay, recipe,
        state: String(statusDoc.state ?? last.outcome),
        exitCode: typeof statusDoc.exit_code === "number" ? statusDoc.exit_code : null,
        reason: typeof statusDoc.reason === "string" ? statusDoc.reason : null,
        stdout, stderr,
        stdoutTruncated: count(tr.stdout) > 0,
        stderrTruncated: count(tr.stderr) > 0
    });

    const receipt = {
        operation: op, intent, tree, overlay, recipe,
        reason: (statusDoc.state === "exited" ? "exit" : statusDoc.state === "cancelled" ? "cancelled" :
            statusDoc.state === "timed_out" ? "timeout" : statusDoc.state === "output_limited" ? "resource" : "launch_error") as
            "exit" | "cancelled" | "timeout" | "resource" | "launch_error",
        exit: statusDoc.state === "exited" ? count(statusDoc.exit_code, 255) : -1,
        signal: statusDoc.signal === null ? null : String(statusDoc.signal),
        cleaned: true,
        truncated: diagnostic.truncated,
        checks: [{ id: "vm5-oracle", passed }]
    };
    ledger.cleaned(op, intent, cleanup, receipt);

    ctx.stdout.write(JSON.stringify({
        ok: true,
        command,
        job: id,
        op,
        stageOp,
        input,
        tree,
        overlay,
        recipe,
        state: statusDoc.state,
        exitCode: statusDoc.exit_code,
        outcome: final.outcome,
        passed,
        elapsedMs: statusDoc.elapsed_ms,
        stageMs,
        totalMs: Date.now() - start,
        exported: exported ?? null,
        cleanup,
        diagnostic
    }) + "\n");
    return final.outcome === "accepted" ? 0 : 1;
});
