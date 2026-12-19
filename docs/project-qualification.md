# Project coding qualification

19 December 2026 · macOS ARM64 · Hull 0.30.3 · Herding Sparks `hs-chat`

Both editing trials passed with a synthetic one-line TypeScript file. The only permitted mutation changed `export const total = 6;` to `export const total = 7;` and preserved the final newline. Both paths returned the same reviewed patch digest, `4420f88b6866fa2cf6b735b5a9e0429d7912d38e808a2f16154d00f2ffe23303`.

| Trial | Observed result |
|---|---|
| [One turn](../qualification/live-project.sh) | The gateway completed the tool probe. Forge observed a completed read followed by a completed edit. The driver compared the exact patch with the predefined change, exported it, ran Git's apply check, applied it in a temporary repository and compared the resulting bytes. |
| [Saved project](../qualification/live-project-session.sh) | The importer captured the synthetic working tree. A model turn produced a pending edit. After reopening, the driver forked the session and approved the reviewed patch in the child. Undo in the parent left the child's approval intact. The reopened child exported the same patch, which passed the Git and byte checks. |

The tests used a protected hscli key through stdin. The scripts remove temporary databases and transcripts. No generated code was executed. Each editing trial used one live coding turn. Session switching, approval and undo were local. Summary generation and continuation after compaction used a simulated gateway in the offline suite. These results cover one model alias and client platform. Other models, Linux clients for this profile, large repositories and Hull-VM jobs remain unqualified.

## Delegated review trial

A separate live check on the same host platform and model alias used only `--tools delegate_review --review-file total.ts` with the original synthetic file. Forge recorded one completed delegation, a nonempty parent answer and an empty patch. The check verified the round trip. It did not grade the reviewer’s findings. Independent simulated streams cover file scoping, cancellation, nested tool rejection and per-turn limits.

## Repeat with an approved gateway

Build both profiles using `sh qualification/project.sh` and `sh qualification/hs-project.sh`. The latter also tests both drivers with an offline transport. For live runs, configure the approved host and requested model as described in the [project guide](project-pilot.md). Supply an absolute protected key-file path. Each live command incurs gateway usage.

```sh
export HSCLI_API_HOST MODEL_ID KEY_FILE
awk 'NR==1 {print; exit}' < "$KEY_FILE" | sh qualification/live-project.sh
sh qualification/live-project-session.sh
```
