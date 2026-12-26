# Supervising a Forge project

For direct repository inspection and optional worker jobs, use the [native Codex profile](codex-mcp.md). This guide covers the separate captured Hull profile. Both use the same MCP protocol. Keep their executables in separate directories.

The first two [roadmap steps](roadmap.md#development-supervision-workstream) let an MCP client inspect a fixed snapshot. Forge answers locally without starting a worker or contacting a gateway. Only the operator can refresh the data. Treat captured documentation, identifiers and diagnostics as untrusted project data.

## Try it on Forge

From a trusted Forge checkout with Hull 0.30.3 and Python 3, build and qualify the stdio server. Create a private directory outside the checkout for each approved project. This example includes the source under `lib/project`, the application manifest summary, routes, diagnostics and the minimal Hull build guide.

```sh
set -eu
umask 077
sh qualification/mcp.sh
bundle=$(mktemp -d)
cp forge-mcp scripts/forge-mcp.sh "$bundle/"
python3 scripts/import-project.py --prompt "Find projectContext" lib/project > "$bundle/request.json"
python3 scripts/capture-hull.py --snapshot "$bundle/request.json" \
  --manifest --routes --errors --context build > "$bundle/forge-supervision.json"
printf 'Launcher: %s/forge-mcp.sh\n' "$bundle"
```

For another trusted Hull project, run the two Python scripts from that project's root using absolute paths to the Forge scripts. Select only approved source paths. The importer accepts files in a Git working tree. A documentation-only installation can skip the importer and run the capture script with just `--context build`.

The directory contains plaintext source. Keep it private. Client tool results may be shared with the client's model provider. Use the launcher with an absolute path so the executable always reads the intended directory. In your client's stdio server configuration use `/bin/sh` as the command and the printed launcher path as the sole argument. A typical server entry uses these two fields.

```json
{
  "command": "/bin/sh",
  "args": ["/absolute/path/to/private/bundle/forge-mcp.sh"]
}
```

See the [Codex MCP guide](https://developers.openai.com/codex/mcp/) or [Claude Code MCP guide](https://code.claude.com/docs/en/mcp) for the surrounding client configuration. No API key belongs in this entry. Ask the client to call `forge_status`, then `forge_plan` with `{"task":"projectContext"}`. Expect a definition in `lib/project/context.ts` and a possible caller in `lib/project/prepare.ts`.

## Capture contract

The operator selects each input explicitly. The capture script runs a fixed set of Hull subcommands. Manifest and route inspection can load application code. Only use these flags on a trusted checkout. Inspection reflects that checkout when captured, which can differ from an older imported snapshot. Regenerate both together when files change. Write a new capture to a temporary file, replace the previous file only on success, then restart the server.

| Operator input | What the client can retrieve |
|---|---|
| `--manifest` | Runtime, mode, declaration flag and module names. Environment, host, secret and filesystem grant lists are excluded. |
| `--routes` | Registered methods and route patterns. |
| `--errors` | Available reload and type diagnostic summaries. Messages can include sensitive excerpts. An empty list does not prove a successful build. |
| `--context build` | A minimal task guide capped at 768 characters with a truncation flag. Repeat for other tasks listed by `hull agent context --list`. |
| `--snapshot request.json` | File count, ranked paths and lexical JS/TS symbol hints. Prompt and resource settings are dropped. |
| `--validate path.js` | Validation status, finding count and any error for an imported file matching the checkout. Repeat for JS, Lua, TS or MTS. Hull 0.30.5 and earlier lack TypeScript validation and can fail to load JS imports. Forge reports those limitations with `supported: false` and `ok: null`. Hull 0.30.6 includes [Hull #1335](https://github.com/artalis-io/hull/pull/1335) and checks single-file syntax and sandbox rules with placeholder imports. Check types and imported names separately. |
| `--proposal proposal.json` | Change summaries and digest from an existing Forge proposal for the same snapshot. Requires `--snapshot`. No answer or patch body is returned. |

Captures use version 1 and are limited to 2 MiB. Source retains the [snapshot limits](project-pilot.md#calls-and-limits). The server checks each proposed before-value and the digest at startup. This establishes consistency with the captured files. It grants no write permission and cannot establish authorship, operator approval, test success or checkout freshness.

## Client contract

The [stdio transport](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) reads one JSON-RPC message per line. Complete [initialization](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle) before listing or calling tools. The server negotiates 2025-11-25 and accepts older 2025-06-18, 2025-03-26 and 2024-11-05 clients. It has no HTTP listener. One process holds one capture in memory until EOF.

| Tool | Arguments | Result |
|---|---|---|
| `forge_status` | None | Capture time, file count, available topics and change count. A null count means no proposal. |
| `forge_hull` | `topic`, optional `offset` | Page of selected Hull facts. The schema enumerates only captured topics. |
| `forge_plan` | `task` of 1–512 characters, optional `offset` | Up to three ranked paths and a page of symbol hints. Exact identifier matches take priority. No model is called. |
| `forge_review` | Optional `offset` | Digest and per-path change spans. The counts describe a contiguous changed region, including intervening unchanged lines. |
| `forge_allocate` | `kind`, `target`, optional `known` and `offset` | Decision, bounded evidence page and stable reference when resolved locally |
| `forge_context` | `previous` path-to-ref map, optional `offset` | New or changed eligible source paths and refs. Null marks a removal. |

Missing inputs remove the corresponding tools from discovery. Every tool returns JSON in one MCP text item. Pages contain at most 12 entries and a zero-based `next` offset or null. Use `symbols.next` for planning. An oversized entry yields an omission marker. Result text is capped at 4,096 JavaScript string units. The server rejects request lines longer than 65,536 units after reading them. Protocol errors use JSON-RPC errors. Tool argument failures use `isError`.

There is no arbitrary command, source read, model launch, live test, patch approval or write endpoint. Use the separate [delegation profile](delegation.md) to run a worker and explicitly import a resulting proposal for review. An MCP client cannot activate further Hull commands by passing arguments. The server does not depend on Hull's own MCP server.

## Resolve a task and reuse context

Request `forge_allocate` with `{"kind":"references","target":"projectContext"}`. The allocator resolves an exact, case-sensitive unique declaration. References are lexical hints limited to the first possible call in each of up to three other files. Empty hints do not establish that a symbol is unused. Use `spans` for one-based identifier columns with an exclusive end. This shares the lexical caller limits and defers ambiguous columns. Use `definition` for just the declaration, `fact` for a captured topic such as `routes`, or `validation` for a captured path. A recorded validation failure is useful evidence. Missing, unsupported or ambiguous evidence defers to the supervisor. The explicit kinds `reason` and `delegate` only advise who should act. No choice grants execution authority.

Keep the returned page and its `ref` together. Repeat the query with that reference in `known` to receive `unchanged: true` when the selected page is identical. Changed evidence returns a fresh page. Each offset has its own reference. Only reuse cached evidence within the same project and authorization scope.

For a source inventory start with `forge_context` and `{"previous":{}}`. Keep the resulting path-to-ref map in the client outside the prompt. After refreshing the capture and restarting the server, compare `forge_status.sourceRef` first. If it changed, page through `forge_context` using the same previous map for every page, then apply additions, updates and removals together. For a map exceeding the request limit, rebuild from an empty map. File refs cover eligible source only. Recheck Hull facts and proposals separately. No source body is returned.

See [persistent workflows](workflows.md) to coordinate the next steps.

## Qualification

`sh qualification/mcp.sh` exercises real Hull commands on synthetic project data and checks protocol handling, tool discovery, paging, field filtering and stale proposal rejection. The optional `sh qualification/mcp-sdk.sh` uses uv to install the official Python SDK in an isolated environment, launches the built server from a different directory and checks planning against Forge itself. It reports snapshot bytes and first result bytes. These measurements exclude the tool schemas, model prompts, client overhead and subsequent calls.
