# Working on Hull Forge with Claude Code

@AGENTS.md

The standalone entry point is `qualification/forge.ts.in`. Build with `stage-forge.ts` in a fresh temporary directory. The root application runs offline fixtures.

- Keep terminal presentation in the terminal adapter. Route commands through the shared session API so the TUI, editor and headless workflows preserve the same review and recovery rules.
- For [native MCP](docs/codex-mcp.md), keep protocol translation in `lib/mcp/` and engineering behavior in the shared services. Codex is the qualified client for local and simulated-worker checks. Claude Code registration remains untested. Keep the read-only server independent of database and network access.
- Use `sh qualification/queue.sh` for worker admission and recovery. The Codex jobs test uses a simulated provider. A completed job or retrieved patch still requires independent verification. Never retry a claimed job under a new ID to recover from an uncertain response.
- For agent changes use the scripted provider in `tests/test_agent.ts`. For streaming and compatibility use the staged templates in `qualification/`. Exercise terminal changes with the composer tests and a real pseudo-terminal.
- Keep routine checks offline. Live calls require explicit endpoint, data scope and budget authorization. Never place keys in arguments, transcripts or fixtures.
- Report what ran, what remains unverified and whether verification happened outside Forge. An approved overlay can still fail engineering acceptance.
