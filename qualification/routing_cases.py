# SPDX-License-Identifier: AGPL-3.0-or-later
def locations():
    for name, prefix, use in [("sum", "", "sum();"), ("ping", "export ", "  ping();"),
                              ("readRow", "async ", "await readRow();")]:
        source = prefix + "function " + name + "() {}"
        a, b = source.index(name) + 1, use.index(name) + 1
        yield name, source, use, [f"def:a.ts:1:{a}:{a+len(name)}", f"call:b.ts:1:{b}:{b+len(name)}"]


def cases():
    for name, source, use, expected in locations():
        yield "B1", name, (
            f"Locate {name} in these two one-line TypeScript files. Return the definition and caller "
            "identifier spans as def:path:line:start:end and call:path:line:start:end. "
            f"One-based columns, exclusive end.\na.ts: {source}\nb.ts: {use}"), expected
    # Hull docs/agent_guide.md, Request and Response APIs.
    for name, prompt, answer in [
        ("route", "For app.get('/u/:id', handler), what JS expression reads the captured id? "
         "Choose req.params.id, req.query.id or req.path.", "req.params.id"),
        ("query", "What JS expression reads the query parameter page? Choose req.params.page, "
         "req.query.page or req.method.", "req.query.page"),
        ("response", "Which JS response method serializes an object to JSON? "
         "Choose res.sendFile, res.status or res.json.", "res.json")]:
        yield "B2", name, "In Hull's JavaScript runtime, " + prompt, [answer]
    for name, expr, answer in [("boundary", "n > 0 && n < 10", ["LOW"]),
                               ("upper", "n >= 0 && n <= 10", ["HIGH"]),
                               ("clean", "n >= 0 && n < 10", [])]:
        yield "B3", name, (
            "Review this TypeScript replacement for integer inputs 0 through 10. "
            "Contract: true exactly for 0 through 9 inclusive. "
            "Report LOW if zero is wrongly rejected and HIGH if ten is wrongly accepted. "
            f"Return an empty array if correct.\nconst valid = (n: number) => {expr};"), answer
