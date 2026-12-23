// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import { Snapshot } from "./snapshot.ts";
import { approve } from "./review.ts";

export function supportedPatchPath(path: string) {
    return /^[A-Za-z0-9_.\x20/+-]+$/.test(path) && !path.split("/").some(part =>
        part.toLowerCase() === ".git" || part !== part.trim());
}

// Full-file hunks preserve exact blank lines and unterminated final lines.
export function gitPatch(files: unknown, input: unknown, expected: string, writable: string[]) {
    const changes = approve(files, input, expected, writable);
    const original = new Snapshot(files);
    let output = "";
    function side(content: string, prefix: string) {
        const lines = content.split("\n");
        const terminated = content.endsWith("\n");
        if (!content || terminated) lines.pop();
        let body = lines.map(line => prefix + line + "\n").join("");
        if (content && !terminated) body += "\\ No newline at end of file\n";
        return { body, range: lines.length ? "1," + lines.length : "0,0" };
    }
    for (const { path, content } of changes) {
        check(supportedPatchPath(path), "unsupported_patch_path");
        const previous = original.get(path);
        const before = side(previous?.content ?? "", "-"), after = side(content, "+");
        output += "diff --git a/" + path + " b/" + path + "\n";
        if (!previous) output += "new file mode 100644\n";
        if (!previous && !content) continue;
        output += "--- " + (previous ? "a/" + path + "\t" : "/dev/null") + "\n+++ b/" + path + "\t\n";
        output += "@@ -" + before.range + " +" + after.range + " @@\n" + before.body + after.body;
    }
    return output;
}
