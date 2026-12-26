// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { SourceView } from "./snapshot.ts";
import { inspectGuidance } from "./guidance.ts";
import { sourceFiles } from "./index.ts";
import { locate } from "./lookup.ts";
import { codeLines, rankSymbols } from "./symbols.ts";

import type { Inspection } from "./input.ts";

const js = /\.[cm]?[jt]sx?$/i;
const c = /\.[ch]$/i;

export function symbolLocations(snapshot: SourceView, kind: "definition" | "references" | "callers", name: string) {
    check(/^[A-Za-z_$][\w$]{0,127}$/.test(name), "invalid_identifier");
    const files = sourceFiles(snapshot).filter(f => js.test(f.path) || c.test(f.path));
    const declarations = new Set(rankSymbols(files, name, ".").filter(d => d.name === name)
        .map(d => JSON.stringify([d.path, d.line])));
    const matches = [];
    let total = 0;
    for (const { path, content, revision } of files) {
        const lines = codeLines(content);
        for (const [i, line] of lines.entries()) {
            if (!line.includes(name)) continue;
            const declaration = declarations.has(JSON.stringify([path, i + 1]));
            const script = declaration ? line.match(/^\s*(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:async\s+)?(?:function|class|interface|type|enum|const|let|var)\s+/) : null;
            for (const hit of line.matchAll(/[\w$]+/g)) {
                if (hit[0] !== name) continue;
                const suffix = line.slice(hit.index + name.length);
                const prefix = line.slice(0, hit.index).trim();
                const signature = c.test(path) && /^[A-Za-z_][\w\s*]*$/.test(prefix) &&
                    !/^(?:return|else|if|while|switch|for)\b/.test(prefix) && /^\s*\(/.test(suffix);
                const definition = script?.[0].length === hit.index || (signature &&
                    /^\s*\([^;{}]*\)\s*\{/.test(suffix + "\n" + (lines[i + 1] ?? "")));
                const call = !definition && !signature && /^\s*\(/.test(suffix);
                if (kind === "definition" && !definition || kind === "callers" && !call ||
                    kind === "references" && definition) continue;
                if (++total <= 64) matches.push({ path, revision, line: i + 1, column: hit.index + 1 });
            }
        }
    }
    return { kind, name, total, matches, truncated: total > matches.length };
}

// Resolve only unambiguous edges inside the selected snapshot. No package or filesystem lookup.
function resolve(files: Set<string>, path: string, spec: string) {
    const parts = path.split("/").slice(0, -1);
    if (js.test(path) && !spec.startsWith("./") && !spec.startsWith("../")) return;
    if (spec.startsWith("/")) return;
    for (const segment of spec.split("/")) {
        if (segment === "..") { if (!parts.pop()) return; }
        else if (segment !== ".") parts.push(segment);
    }
    const base = parts.join("/");
    if (files.has(base)) return base;
    const candidates = c.test(path) ? [spec, "include/" + spec] :
        [".ts",".js",".mts",".mjs","/index.ts","/index.js"].map(ext => base + ext);
    const found = candidates.filter(p => files.has(p));
    if (found.length === 1) return found[0];
}

function dependencies(snapshot: SourceView, kind: "impact" | "dependencies", target: string) {
    check(snapshot.get(target), "missing_file");
    const files = new Set(snapshot.paths());
    const matches = [];
    let total = 0;
    for (const { path, content, revision } of sourceFiles(snapshot)) {
        if (kind === "dependencies" && target !== path || !js.test(path) && !c.test(path)) continue;
        const raw = content.split(/\r\n?|\n/);
        for (const [i, code] of codeLines(content).entries()) {
            const prefix = c.test(path) ? /^\s*#\s*include\s*/ : /^\s*(?:import|export)\b/;
            if (!prefix.test(code)) continue;
            const spec = c.test(path) ? raw[i].match(/^\s*#\s*include\s*["<]([^">]+)[">]/)?.[1] :
                raw[i].match(/^\s*(?:import\s*|(?:import|export)\s+[^"'\x60;]*?\bfrom\s*)["']([^"']+)["']/)?.[1];
            if (!spec) continue;
            const resolved = resolve(files, path, spec);
            if (kind === "impact" && resolved !== target) continue;
            if (++total <= 64) matches.push({ path, revision, line: i + 1, spec, resolved: resolved ?? null });
        }
    }
    return { kind, target, total, matches, truncated: total > matches.length };
}

export function inspect(snapshot: SourceView, kind: Inspection, target: string) {
    switch (kind) {
    case "locate": return locate(snapshot, target);
    case "instructions": return inspectGuidance(snapshot, target);
    case "impact":
    case "dependencies": return dependencies(snapshot, kind, target);
    default: return symbolLocations(snapshot, kind, target);
    }
}
