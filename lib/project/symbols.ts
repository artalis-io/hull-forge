// SPDX-License-Identifier: AGPL-3.0-or-later
// Lexical hints only. Names are local to the supplied snapshot, never resolved
// through the filesystem or by loading project code.
type Source = { path: string, content: string }
type Definition = { path: string, line: number, kind: string, name: string, params?: string[] }
type Sites = Map<string, number>

export function codeLines(text: string) {
    // Preserve positions while masking comments, strings and template literals.
    return text.replace(/\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\\r\n])*"?|'(?:\\[\s\S]|[^'\\\r\n])*'?|\x60(?:\\[\s\S]|[^\x60\\])*\x60?/g,
        part => part.replace(/[^\r\n]/g, " ")).split(/\r\n?|\n/);
}

const declaration = /^\s*(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:async\s+)?(function|class|interface|type|enum|const|let|var)\s+([A-Za-z_$][\w$]*)/;

function parameters(tail: string) {
    const list = tail.match(/^\s*(?:<[^>]*>\s*)?\(([^()]*)\)/);
    if (!list) return;
    if (!list[1].trim()) return [];
    const names = list[1].split(",").map(arg => arg.match(/^\s*(?:\.\.\.)?([A-Za-z_$][\w$]*)/)?.[1]);
    if (names.length <= 8 && names.every(Boolean)) return names as string[];
}

function scan(file: Source, definitions: Definition[], calls: Map<string, Sites>) {
    const { path, content } = file;
    for (const [index, code] of codeLines(content).entries()) {
        const line = index + 1;
        const match = code.match(declaration);
        let start = 0;
        if (match) {
            const [, kind, name] = match;
            start = match[0].length;
            const tail = code.slice(start);
            const arrow = /^(const|let|var)$/.test(kind) && tail.match(/^\s*=\s*(?:async\s+)?(\([^()]*\))\s*=>/);
            const params = kind === "function" ? parameters(tail) : arrow ? parameters(arrow[1]) : undefined;
            definitions.push({ path, line, kind, name, params });
        }
        // One location per calling file. Skip the declaration's own name.
        for (const call of code.slice(start).matchAll(/(?<![\w$])([A-Za-z_$][\w$]*)\s*\(/g)) {
            const name = call[1];
            const sites = calls.get(name) ?? new Map<string, number>();
            if (!sites.has(path)) sites.set(path, line);
            calls.set(name, sites);
        }
    }
}

export function symbolNames(prompt: string) {
    return new Set(prompt.toLowerCase().match(/[a-z_$][\w$]*/g) ?? []);
}

export function rankSymbols(files: readonly Source[], prompt: string, focus: string) {
    const definitions: Definition[] = [], calls = new Map<string, Sites>();
    for (const file of files) {
        if (/\.[cm]?[jt]sx?$/i.test(file.path)) scan(file, definitions, calls);
    }
    const names = symbolNames(prompt);
    const paths = new Set(prompt.split(/[\s"'(),:]+/));
    const named = (path: string) => paths.has(path) || paths.has(path.split("/").pop()!);
    const inFocus = (path: string) => path.startsWith(focus + "/");
    const references = new Map<string, [string, number][]>();
    for (const [name, sites] of calls) {
        const priority = (path: string) => Number(named(path)) * 2 + Number(inFocus(path));
        references.set(name, Array.from(sites).sort(([a], [b]) => priority(b) - priority(a)));
    }
    // Snapshot order breaks ties. Direct name and path matches outrank popularity.
    const ranked = definitions.map(def => {
        const sites = references.get(def.name) ?? [];
        const score = (names.has(def.name.toLowerCase()) ? 1024 : 0) + (named(def.path) ? 512 : 0)
            + (sites.length && named(sites[0][0]) ? 256 : 0) + (inFocus(def.path) ? 128 : 0)
            + Math.min(127, sites.length);
        return { def, sites, score };
    });
    return ranked.sort((a, b) => b.score - a.score).map(({ def, sites }) => {
        const possibleCallers = sites.slice(0, 4).filter(([path]) => path !== def.path).slice(0, 3);
        return { ...def, possibleCallers: possibleCallers.length ? possibleCallers : undefined };
    });
}

// Exact columns only when the lexical hint identifies a unique occurrence on the line.
export function symbolSpans(files: readonly Source[], name: string) {
    const answers: string[] = [];
    function span(kind: string, path: string, line: number) {
        const text = files.find(file => file.path === path)!.content.split(/\r\n?|\n/)[line - 1];
        const start = text.indexOf(name) + 1;
        if (start && start === text.lastIndexOf(name) + 1)
            answers.push([kind, path, line, start, start + name.length].join(":"));
    }
    const found = rankSymbols(files, name, ".").filter(d => d.name === name);
    if (found.length === 1) {
        const d = found[0];
        span("def", d.path, d.line);
        for (const [path, line] of d.possibleCallers ?? []) span("call", path, line);
    }
    return answers;
}
