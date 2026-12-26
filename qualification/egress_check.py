# SPDX-License-Identifier: AGPL-3.0-or-later
"""Restrict the supported TS import dialect and runtime capabilities of packaged sources."""
import re

# An allowlist makes newly added runtime modules unavailable until reviewed.
local = {"app", "crypto", "db", "encoding", "fs", "sse-client", "time", "tui", "uuid"}
trusted = {"live.ts", "project/cli.ts", "delegation/cli.ts", "supervisor/cli.ts", "review-attribution.ts.in", "forge.ts.in"}
declaration = re.compile(r"""(?m)^\s*(import|export)\s+(?:(type)\s+)?(?:\{[\w\s,]*\}\s+from\s+)?["']([\w./:@-]+)["']\s*;""")


def inspect(name, source):
    def edge(match):
        spec = match[3]
        if spec.startswith("."):
            return ""
        if spec == "hull:http-client" and (match[2] or name == "egress/transport.ts"):
            return ""
        if spec not in {"hull:" + mod for mod in local}:
            raise ValueError(f"{name} cannot import {spec}")
        return ""

    rest = declaration.sub(edge, source)
    # Restrict exceptions to the specific CLI literals and anchored source-query
    # grammar. Keep scanning surrounding code, computed access and all module edges.
    literals = {
        "standalone/options.ts": '"--repair-from"',
        "verification/commands.ts": '"import "',
        "test_envelopes.ts.in": '"/verify import "',
        "test_continuity.ts.in": '"/verify import "',
        "repair-replay.ts.in": '"/verify import "',
        "project/interactive.ts": ' | import JSON]"',
    }
    if name in literals:
        rest = rest.replace(literals[name], '""')
    if name == "project/inspection.ts":
        rest = rest.replace(r'^\s*(?:import|export)\b', '')
        rest = rest.replace(r'^\s*(?:import\s*|(?:import|export)\s+', '')
    if re.search(r"""\b(?:import|require|fetch|WebSocket|XMLHttpRequest|EventSource|Deno|Bun|globalThis|eval|Function)\b|\bfrom\s*["']|\bexport\s*\*""", rest):
        raise ValueError(f"Unsupported module syntax or runtime capability in {name}")
    for mod in re.findall(r'["\']hull/([\w.-]+)@', source):
        # The isolated Codex test server accepts loopback requests only. No client capability.
        if name == "codex-responses.ts.in" and mod == "http-server":
            continue
        if mod not in local | {"http-client"}:
            raise ValueError(f"Unexpected manifest capability {mod} in {name}")


def check(root, edges, closures):
    if "hull:fs" in closures["project/cli.ts"]:
        raise ValueError("Snapshot CLI must not load a filesystem adapter")
    for path in root.rglob("*.ts"):
        inspect(path.relative_to(root).as_posix(), path.read_text())
    for path in [root.parent / "app.ts", *(root.parent / "qualification").glob("*.ts.in")]:
        inspect(path.name, path.read_text())
        for spec in declaration.finditer(path.read_text()):
            if spec[3].startswith("."):
                dep = (root.parent / spec[3]).resolve()
                if path.name.startswith("test_") or path.name == "sse.ts.in":
                    continue
                if not dep.is_relative_to(root) or not dep.is_file():
                    raise ValueError(f"Untracked entry dependency {spec[3]}")
                edges.setdefault(path.name, set()).add(dep.relative_to(root).as_posix())
    for name, deps in edges.items():
        if "inference/admission.ts" in deps and not name.startswith("inference/"):
            raise ValueError(f"Broker-only admission dependency in {name}")
        if "egress/transport.ts" in deps and name != "egress/profiles.ts":
            raise ValueError(f"Direct transport dependency in {name}")
        if "egress/profiles.ts" in deps and name not in trusted:
            raise ValueError(f"Unauthorized composition in {name}")
        if name.startswith("providers/") and any(d.startswith(("egress/", "disclosure/")) for d in closures[name]):
            raise ValueError(f"Provider reaches authorization in {name}")


def controls():
    for name, literal in [("standalone/options.ts", '"--repair-from"'),
                          ("verification/commands.ts", '"import "'),
                          ("test_envelopes.ts.in", '"/verify import "'),
                          ("test_continuity.ts.in", '"/verify import "'),
                          ("repair-replay.ts.in", '"/verify import "')]:
        inspect(name, "const label = " + literal)
        for suffix in ['; import("hull:http-client")', '; fetch(url)']:
            try:
                inspect(name, "const label = " + literal + suffix)
            except ValueError:
                continue
            raise AssertionError(name + suffix)
    for source in ['import { httpClient } from "hull:http-client";', 'import { net } from "hull:net";',
                   'export * from "hull:http-client";', 'import("hull:http-client")', 'fetch(url)',
                   'import x from "node:https";', 'import { unknown } from "hull:future";',
                   'app.manifest({modules:["hull/socket@1"]});']:
        try:
            inspect("ordinary.ts", source)
        except ValueError:
            continue
        raise AssertionError(source)

def broker_boundary(root):
    """The broker's build includes only contract, disclosure, transport and protocol primitives."""
    broker = root.parent / "broker"
    shared = {"inference/wire.ts", "inference/admission.ts", "egress/transport.ts",
              "disclosure/authority.ts", "disclosure/kernel.ts", "disclosure/policy.ts",
              "protocol/fault.ts", "protocol/types.ts", "protocol/cancel.ts"}
    files = list(broker.rglob("*.ts"))
    if not files:
        raise ValueError("Missing broker sources")
    for path in files + [root / dep for dep in sorted(shared)]:
        source = path.read_text()
        name = path.relative_to(root.parent).as_posix()
        if path.is_relative_to(broker):
            inspect(name, source)
        for match in declaration.finditer(source):
            spec = match[3]
            if not spec.startswith("."):
                if not match[2] and spec not in {"hull:crypto", "hull:encoding", "hull:http-client"}:
                    raise ValueError(f"Unexpected broker runtime import in {name}: {spec}")
                continue
            dep = (path.parent / spec).resolve()
            if not dep.is_file():
                raise ValueError(f"Missing dependency {spec} in {name}")
            if dep.is_relative_to(broker):
                continue
            edge = dep.relative_to(root).as_posix()
            if match[2] and path == root / "egress/transport.ts" and edge in {
                    "providers/herding.ts", "disclosure/receipts.ts"}:
                continue  # erased by the Hull TypeScript frontend
            if edge not in shared:
                raise ValueError(f"Broker dependency outside runtime contract in {name}: {edge}")
            if edge == "egress/transport.ts" and path != broker / "service.ts":
                raise ValueError(f"Unexpected broker transport composition in {name}")
