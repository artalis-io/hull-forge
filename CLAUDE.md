# Hull Forge for Claude Code

@AGENT.md

Use the shared project guide above for runtime constraints, code ownership and validation. Start with the offline profile unless the task specifically concerns the gateway.

- For turn or policy changes, reproduce the behavior with the scripted provider in `tests/test_agent.ts`.
- For streaming changes, inject responses in `qualification/test_herding.ts.in` and run `./qualification/herding.sh`. Edit the source templates directly. The staging directory is temporary.
- `qualification/live.sh` sends data to an external service and can incur charges. Keep routine checks offline.
- When reporting results, identify the profile tested and any checks skipped. Use [the P2 report](docs/p2-qualification.md) for historical live results.
