# Working on Hull Forge with Claude Code

@AGENTS.md

The standalone entry point is `qualification/forge.ts.in`. Build with `stage-forge.ts` in a fresh temporary directory. The root application runs offline fixtures.

- Keep terminal presentation in the terminal adapter. Route commands through the shared session API so the TUI, editor and headless workflows preserve the same review and recovery rules.
- For agent changes use the scripted provider in `tests/test_agent.ts`. For streaming and compatibility use the staged templates in `qualification/`. Exercise terminal changes with the composer tests and a real pseudo-terminal.
- Keep routine checks offline. Live calls require explicit endpoint, data scope and budget authorization. Never place keys in arguments, transcripts or fixtures.
- Report what ran, what remains unverified and whether verification happened outside Forge. An approved overlay can still fail engineering acceptance.
