// SPDX-License-Identifier: AGPL-3.0-or-later
// Developer tool. Assemble the standalone profile in a fresh HULL_STATE_DIR.
import { app } from "hull:app";
import { fs } from "hull:fs";
import { encoding } from "hull:encoding";

app.manifest({
    state: { name: "forge-stage" }, env: ["HULL_STATE_DIR"],
    modules: ["hull/fs@1", "hull/encoding@1"],
    fs: { read: ["lib/", "qualification/", "@state/src/"], write: ["@state/src/"] }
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
    const seen = new Set<string>();
    function stage(input: string, output: string) {
        if (seen.has(output)) return;
        seen.add(output);
        const source = encoding.utf8.decode(fs.read(input));
        if (source === null) throw Error(input);
        // Follow Forge's static named imports and re-exports, including type dependencies.
        const edges = /^(?:import|export)\s+(?:type\s+)?\{[^}]*\}\s+from\s+["']([^"']+)["']/gm;
        for (const match of source.matchAll(edges)) {
            const spec = match[1];
            if (spec.startsWith("hull:")) continue;
            const dependency = resolve(output, spec);
            stage(dependency, dependency);
        }
        fs.write("@state/src/" + output, source, { private: true });
    }
    stage("qualification/forge.ts.in", "app.ts");
    if (ctx.args.includes("--tests")) {
        for (const name of ["compatible", "disclosure", "herding", "hs_project"])
            stage("qualification/test_" + name + ".ts.in", "tests/test_" + name + ".ts");
    }
    ctx.stdout.write("Staged " + seen.size + " Hull TypeScript files in $HULL_STATE_DIR/src\n");
    return 0;
});
