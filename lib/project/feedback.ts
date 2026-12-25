// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Message } from "../protocol/types.ts";

// Project known error codes only. No raw arguments, paths or model instructions.
const recovery = new Map([
    ["stale_revision", "Read the current revision if permitted. Recheck the intended change before editing."],
    ["no_match", "Check the current source, including whitespace. Use an exact match."],
    ["ambiguous_match", "Include enough surrounding source to identify exactly one match."],
    ["overlapping_edits", "Combine overlapping replacements against the same original revision."],
    ["function_unresolved", "No unique lexical C definition. Use grep and explicit line ranges."],
    ["line_too_large", "Request one range at a time. A line exceeding the byte cap cannot be read in full."],
    ["invalid_offset", "Check the current page and use its one-based next_offset if present."],
    ["missing_file", "File unavailable in this snapshot. Check selected paths before retrying."],
    ["missing_directory", "No selected files under this directory. Check paths in the snapshot."],
    ["outside_selection", "Use only selected paths. Report missing evidence if it is required."],
    ["deny", "Respect the current grant. Report the blocked operation instead of retrying it."]
]);

export function projectFeedback(history: Message[]): Message[] {
    return history.map(message => {
        if (message.role !== "tool" || !message.error) return message;
        const hint = recovery.get(message.content);
        return { role: "tool", callId: message.callId, content: message.content, error: true, hint };
    });
}
