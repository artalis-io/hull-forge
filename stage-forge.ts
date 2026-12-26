// SPDX-License-Identifier: AGPL-3.0-or-later
// Developer tool. Assemble the standalone profile in a fresh HULL_STATE_DIR.
import { app } from "hull:app";
import { fs } from "hull:fs";
import { encoding } from "hull:encoding";

app.manifest({
    state: { name: "forge-stage" }, env: ["HULL_STATE_DIR"],
    modules: ["hull/fs@1", "hull/encoding@1"],
    fs: { read: ["lib/", "host/", "qualification/", "@state/src/"], write: ["@state/src/"] }
});

function resolve(parent: string, spec: string) {
    const parts = parent.split("/").slice(0, -1);
    for (const part of spec.split("/")) {
        if (part === ".") continue;
        if (part === "..") {
            if (!parts.pop()) throw Error("dependency outside package");
        } else parts.push(part);
    }
    const path = parts.join("/");
    if (!/^lib\/[a-zA-Z0-9_./-]+\.ts$/.test(path)) throw Error("unexpected dependency " + path);
    return path;
}

app.main(ctx => {
    if (!ctx.env.HULL_STATE_DIR || (fs.stat("@state/src") && fs.list("@state/src").length))
        throw Error("Set HULL_STATE_DIR to a fresh temporary directory");
    const controls = ctx.args.includes("--host-controls");
    const host = controls || ctx.args.includes("--host-check");
    // Display-only native build target. Unlabelled stages omit the architecture.
    const target = ctx.args.find(arg => arg.startsWith("--arch="))?.slice(7);
    const arch = target === "aarch64" ? "arm64" : target;
    if (target !== undefined && arch !== "arm64" && arch !== "x86_64") throw Error("Unknown build architecture");
    const allowed = new Set(["app", "db", "fs", "crypto", "encoding", "time"]);
    const seen = new Set<string>();
    function stage(input: string, output: string) {
        if (seen.has(output)) return;
        seen.add(output);
        const source = encoding.utf8.decode(fs.read(input));
        if (source === null) throw Error(input);
        if (host) {
            // Keep the entire checker's dependency closure offline. Only its entry can launch.
            for (const match of source.matchAll(/["']hull[:/]([\w-]+)/g)) {
                if (!allowed.has(match[1]) && !(output === "app.ts" && !controls && match[1] === "exec"))
                    throw Error("Unexpected host module in " + input);
            }
            if (/\bhosts\s*:|\bimport\s*\(/.test(source)) throw Error("Unexpected host authority in " + input);
        }
        // Follow Forge's static named imports and re-exports, including type dependencies.
        const edges = /^(?:import|export)\s+(?:type\s+)?\{[^}]*\}\s+from\s+["']([^"']+)["']/gm;
        for (const match of source.matchAll(edges)) {
            const spec = match[1];
            if (spec.startsWith("hull:")) continue;
            const dependency = resolve(output, spec);
            stage(dependency, dependency);
        }
        const content = arch && output === "lib/standalone/options.ts"
            ? source.replace('export const architecture = "";', 'export const architecture = "' + arch + '";')
            : source;
        fs.write("@state/src/" + output, content, { private: true });
    }
    const profile = ["--mcp", "--mcp-jobs", "--mcp-worker", "--mcp-recover"].find(flag => ctx.args.includes(flag));
    if (profile) {
        if (ctx.args.length !== 1) throw Error("select one MCP profile");
        const entry = profile === "--mcp" ? "inspect" : profile === "--mcp-jobs" ? "jobs" : profile === "--mcp-recover" ? "recover" : "worker";
        stage("qualification/" + entry + "-mcp.ts.in", "app.ts");
    } else if (host) {
        if (ctx.args.length !== 1) throw Error("host profile must be selected alone");
        stage(controls ? "host/controls.ts.in" : "host/check.ts.in", "app.ts");
    } else stage("qualification/forge.ts.in", "app.ts");
    if (ctx.args.includes("--tests")) {
        for (const name of ["continuity", "compatible", "disclosure", "herding", "hs_project", "envelopes"])
            stage("qualification/test_" + name + ".ts.in", "tests/test_" + name + ".ts");
    }
    ctx.stdout.write("Staged " + seen.size + " Hull TypeScript files in $HULL_STATE_DIR/src\n");
    return 0;
});
