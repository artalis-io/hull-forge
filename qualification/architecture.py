#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Check static TypeScript module edges, including type-only dependencies."""
from pathlib import Path
import re
import egress_check

root = Path(__file__).resolve().parents[1] / "lib"
edges = {}
imports = re.compile(r"""^\s*(?:import|export)\s+(?:(?:type\s+)?(?:\{[^}]*\}|\*[^;]*)\s+from\s+)?["']([^"']+)["']""", re.M)
for file in root.rglob("*.ts"):
    name = file.relative_to(root).as_posix()
    deps = set()
    for spec in imports.findall(file.read_text()):
        if spec.startswith("."):
            path = (file.parent / spec).resolve()
            if not path.is_file():
                raise SystemExit(f"{name} imports missing {spec}")
            spec = path.relative_to(root).as_posix()
        deps.add(spec)
    edges[name] = deps


def visit(name, stack):
    if name in stack:
        raise SystemExit("Cycle " + " -> ".join(stack + [name]))
    if name not in closures:
        dependencies = set()
        for dep in edges.get(name, ()):
            dependencies.add(dep)
            dependencies.update(visit(dep, stack + [name]))
        closures[name] = dependencies
    return closures[name]


closures = {}
for name in edges:
    visit(name, [])


def restrict(prefix, *allowed):
    sources = [name for name in edges if name.startswith(prefix)]
    if not sources:
        raise SystemExit(f"No modules matched {prefix}")
    for source in sources:
        for dep in closures[source]:
            if not dep.startswith(allowed):
                raise SystemExit(f"Unexpected dependency from {source} to {dep}")


pure = ("protocol/", "hull:encoding")
restrict("routing/", "routing/")
restrict("evaluation/", "evaluation/", "routing/contracts.ts", "project/symbols.ts")
restrict("preview/", "preview/", "protocol/", "routing/contracts.ts", "evaluation/", "project/symbols.ts")
for name, deps in closures.items():
    if not name.startswith(("routing/", "evaluation/", "preview/")):
        if any(dep.startswith(("routing/", "evaluation/", "preview/")) for dep in deps):
            raise SystemExit(f"Offline routing dependency outside preview: {name}")
restrict("delegation/contracts.ts", *pure)
restrict("delegation/ledger.ts", *pure, "delegation/contracts.ts")
restrict("delegation/budget.ts", *pure, "context/budget.ts", "delegation/contracts.ts")
restrict("delegation/review.ts", *pure, "delegation/contracts.ts")
restrict("delegation/output.ts", *pure)
restrict("delegation/task.ts", *pure, "delegation/output.ts", "delegation/review.ts", "project/registry.ts", "project/snapshot.ts", "tools/dispatcher.ts", "tools/contracts.ts",
         "delegation/budget.ts", "delegation/contracts.ts", "context/budget.ts", "hull:crypto")
restrict("mcp/server.ts", *pure)
restrict("workflow/plan.ts", "protocol/", "economics/measurement.ts")
restrict("workflow/store.ts", "protocol/", "workflow/plan.ts", "economics/measurement.ts")
restrict("economics/compare.ts", "protocol/", "economics/measurement.ts")
restrict("economics/receipt.ts", "protocol/", "economics/measurement.ts", "delegation/contracts.ts")
restrict("economics/measurement.ts", "protocol/")
restrict("allocation/", "allocation/")
restrict("inference/", "inference/")
for name, deps in closures.items():
    if not name.startswith("inference/") and any(d.startswith("inference/admission") for d in deps):
        raise SystemExit(f"Application module reaches broker admission contract: {name}")
evidence = ("supervision/", "allocation/", "project/index.ts", "project/symbols.ts", "project/lines.ts",
            "project/review.ts", "project/snapshot.ts", "resources/catalog.ts", "hull:crypto")
restrict("disclosure/kernel.ts", "disclosure/kernel.ts")
restrict("disclosure/", *pure, "disclosure/", "hull:crypto")
restrict("delegation/summary.ts", *pure, "delegation/contracts.ts")
restrict("delegation/completion.ts", *pure, "delegation/contracts.ts", "project/snapshot.ts",
         "project/review.ts", "hull:crypto")
restrict("supervisor/history.ts", *pure, "supervision/context.ts", "project/snapshot.ts", "hull:crypto")
restrict("supervisor/context.ts", *pure, "workflow/plan.ts", "economics/measurement.ts")
restrict("supervisor/evidence.ts", *pure, *evidence, "delegation/contracts.ts")
restrict("supervisor/binding.ts", "protocol/", "delegation/contracts.ts", "workflow/plan.ts",
         "workflow/store.ts", "economics/measurement.ts")
restrict("workflow/commands.ts", "protocol/", "workflow/", "economics/", "delegation/contracts.ts")
restrict("supervision/", *pure, *evidence)
restrict("mcp/tools.ts", *pure, *evidence, "mcp/server.ts", "mcp/schema.ts")
restrict("mcp/", *pure, *evidence, "mcp/", "services/ports.ts")
restrict("services/ports.ts", *pure)
for name in ("mcp/jobs.ts", "mcp/query.ts"):
    restrict(name, *pure, "mcp/schema.ts", "mcp/server.ts", "services/ports.ts")
for name in ("standalone/mcp.ts", "services/jobs.ts", "services/query.ts"):
    for dep in closures[name]:
        if dep.startswith(("providers/", "agent/", "egress/", "project/gateway", "delegation/worker", "hull:db")):
            raise SystemExit(f"MCP query path reaches execution: {name} -> {dep}")
restrict("resources/", *pure, "resources/")
restrict("tools/dispatcher.ts", *pure, "tools/contracts.ts")
restrict("project/metadata.ts", *pure)
restrict("verification/backend.ts", *pure)
restrict("verification/records.ts", *pure, "verification/backend.ts")
restrict("verification/commands.ts", *pure, "verification/backend.ts")
restrict("hullvm/", *pure, "hullvm/", "verification/development.ts", "verification/records.ts", "verification/backend.ts", "hull:crypto")
restrict("benchmark/", *pure, "benchmark/")
for name, deps in closures.items():
    if not name.startswith("benchmark/") and any(dep.startswith("benchmark/") for dep in deps):
        raise SystemExit(f"Runtime module reaches benchmark harness: {name}")
restrict("project/lines.ts", *pure)
restrict("project/changes.ts", *pure, "project/review.ts", "project/snapshot.ts", "hull:crypto")
restrict("project/symbols.ts", *pure)
restrict("project/c-functions.ts", *pure, "project/symbols.ts")
restrict("project/inventory.ts", *pure, "project/c-functions.ts", "project/snapshot.ts", "project/symbols.ts", "hull:crypto")
restrict("project/prepare.ts", *pure, "project/c-functions.ts", "project/inventory.ts", "hull:crypto", "project/metadata.ts", "project/symbols.ts", "resources/", "project/context.ts", "project/index.ts", "project/snapshot.ts")
restrict("project/reference.ts", *pure, "project/reference.ts", "hull:crypto")
restrict("project/tools.ts", *pure, "project/c-functions.ts", "project/symbols.ts", "tools/dispatcher.ts", "tools/contracts.ts", "project/snapshot.ts", "project/lines.ts", "project/registry.ts", "project/reference.ts", "hull:crypto")
for dep in closures["project/reviewer.ts"]:
    if dep in {"project/tools.ts", "project/gateway.ts", "project/store.ts", "providers/herding.ts",
               "hull:db", "hull:http-client", "hull:fs"}:
        raise SystemExit(f"Reviewer reaches concrete adapter {dep}")
restrict("project/navigation.ts", *pure, "project/checkpoints.ts", "project/metadata.ts", "verification/backend.ts", "project/input.ts", "project/snapshot.ts",
         "project/changes.ts", "project/review.ts", "hull:crypto")
restrict("project/events.ts", *pure)
# The console translates commands. Only the shared session owns mutations.
for dep in edges["standalone/stdio.ts"]:
    if dep not in {"project/session.ts", "project/presentation.ts", "project/input.ts", "project/task.ts", "project/snapshot.ts",
                   "protocol/types.ts", "protocol/limits.ts"}:
        raise SystemExit(f"Editor adapter reaches outside session API: {dep}")
for dep in edges["project/interactive.ts"]:
    if dep not in {"project/session.ts", "project/presentation.ts", "project/ports.ts", "project/events.ts", "project/lines.ts",
                   "project/browsing.ts", "project/navigation.ts", "project/input.ts",
                   "protocol/cancel.ts", "protocol/types.ts", "verification/commands.ts"}:
        raise SystemExit(f"Terminal command adapter reaches outside session API: {dep}")
for name in ("project/session.ts", "project/ports.ts", "project/runtime.ts", "project/saved.ts", "agent/engine.ts"):
    for dep in closures[name]:
        if dep.startswith(("standalone/", "egress/", "disclosure/", "project/interactive", "project/terminal",
                           "project/store", "project/cli", "project/gateway", "sessions/sqlite")) or (
                dep.startswith("providers/") and dep != "providers/response.ts") or (
                dep.startswith("hull:") and dep not in {"hull:encoding", "hull:crypto"}):
            raise SystemExit(f"Session or engine reaches a concrete adapter: {name} -> {dep}")
session_sources = ("project/session.ts", "project/ports.ts")
direct = set().union(*(edges[name] for name in session_sources))
reachable = set().union(*(closures[name] for name in session_sources))
for dep in sorted(reachable, key=lambda path: (path not in direct, path)):
    concrete_verifier = dep.startswith("verification/") and dep not in {
        "verification/backend.ts", "verification/records.ts"
    }
    if concrete_verifier or dep.startswith("agent/") or dep in {"project/runtime.ts", "project/tools.ts"}:
        raise SystemExit(f"Session must use injected runtime ports: {dep}")
for name, deps in closures.items():
    if name.startswith("verification/") and any(d.startswith("standalone/") for d in deps):
        raise SystemExit(f"Verifier depends on standalone assembly: {name}")
if "standalone/options.ts" in closures["standalone/verifier.ts"]:
    raise SystemExit("Host check must parse only its own selection options")
for name, deps in closures.items():
    if name != "project/terminal.ts" and "hull:tui" in deps:
        raise SystemExit(f"Terminal dependency outside terminal adapter: {name}")
for dep in (closures["project/interactive.ts"] | closures["project/client.ts"] |
            closures["delegation/worker.ts"]):
    if dep in {"delegation/ledger.ts", "project/gateway.ts", "project/store.ts", "project/tools.ts", "project/export.ts",
               "providers/herding.ts", "hull:db", "hull:http-client", "hull:fs"}:
        raise SystemExit(f"Project workflow reaches concrete adapter {dep}")
print(f"PASS static dependency boundaries and cycle check across {len(edges)} modules")

egress_check.controls()
egress_check.broker_boundary(root)
egress_check.check(root, edges.copy(), closures)
print("PASS network capability allowlist, provider separation and entry profiles")
