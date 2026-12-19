// SPDX-License-Identifier: AGPL-3.0-or-later
// Metadata-only discovery follows psi resource_loader. See docs/upstream-psi-inventory.md.
import { encoding } from "hull:encoding";

export type Source = {
    paths(): string[]
    get(path: string): { readonly content: string } | undefined
}
export type Skill = { name: string, description: string, path: string, manual: boolean }
type Template = { name: string, path: string }
type Diagnostic = { path: string, reason: "invalid_skill" | "duplicate_skill" | "duplicate_prompt" }
export type Catalog = { skills: Skill[], prompts: Template[], diagnostics: Diagnostic[] }

const roots = [".psi", ".pi", ".agents"];
export function resourcePath(path: string) {
    return roots.some(root => path.startsWith(root + "/"));
}

// Strict scalar subset. In particular, never infer permissions from frontmatter.
export function skillHeader(text: string) {
    const header = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text.slice(0, 8192));
    if (!header || encoding.utf8.encode(header[0]).length > 8192) return;
    return { fields: header[1], length: header[0].length };
}

function metadata(path: string, text: string): Skill | undefined {
    const header = skillHeader(text);
    if (!header) return;
    const fields = new Map<string, string>();
    for (const line of header.fields.split(/\r?\n/)) {
        const match = /^(name|description|disable-model-invocation):[ \t]*(.*)$/.exec(line);
        if (!match) continue;
        const key = match[1];
        if (fields.has(key)) return;
        let value = match[2].trim();
        if (value.startsWith('"') || value.startsWith("'")) {
            if (value.length < 2 || value.at(-1) !== value[0]) return;
            value = value.slice(1, -1).trim();
        }
        fields.set(key, value);
    }
    const name = fields.get("name") ?? path.split("/").at(-2)!;
    const description = fields.get("description");
    const flag = fields.get("disable-model-invocation") ?? "false";
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(name) || name.includes("--") || name.endsWith("-") ||
        !description || /^[>|][+-]?$/.test(description) || encoding.utf8.encode(description).length > 1024 ||
        (flag !== "true" && flag !== "false")) return;
    return { name, description, path, manual: flag === "true" };
}

export function discover(source: Source): Catalog {
    const skills: Skill[] = [], prompts: Template[] = [], diagnostics: Diagnostic[] = [];
    const paths = source.paths().slice().sort();
    for (const root of roots) {
        const base = root + "/skills/";
        const bundles = new Set(paths.filter(p => p.startsWith(base) && p.endsWith("/SKILL.md"))
            .map(p => p.slice(0, -"/SKILL.md".length)));
        for (const directory of bundles) {
            const parts = directory.slice(base.length).split("/");
            if (parts.some(p => !p || p.startsWith(".") || p === "node_modules")) continue;
            if (parts.some((_, i) => i > 0 && bundles.has(base + parts.slice(0, i).join("/")))) continue;
            const path = directory + "/SKILL.md";
            const skill = metadata(path, source.get(path)!.content);
            if (!skill) diagnostics.push({ path, reason: "invalid_skill" });
            else if (skills.some(s => s.name === skill.name)) diagnostics.push({ path, reason: "duplicate_skill" });
            else skills.push(skill);
        }
        if (root === ".agents") continue;
        const prefix = root + "/prompts/";
        for (const path of paths) {
            if (!path.startsWith(prefix)) continue;
            const name = /^([\w-]+)\.md$/.exec(path.slice(prefix.length))?.[1];
            if (!name) continue;
            if (prompts.some(t => t.name === name)) diagnostics.push({ path, reason: "duplicate_prompt" });
            else prompts.push({ name, path });
        }
    }
    return { skills, prompts, diagnostics };
}
