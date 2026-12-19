// SPDX-License-Identifier: AGPL-3.0-or-later
export function lines(text: string) {
    const parts = text.split("\n");
    if (parts[parts.length - 1] === "") parts.pop();
    return parts;
}

export function changedLines(previous: string, content: string) {
    const before = lines(previous), after = lines(content);
    let start = 0;
    while (start < before.length && before[start] === after[start]) start++;
    while (before.length > start && after.length > start && before[before.length - 1] === after[after.length - 1]) {
        before.pop();
        after.pop();
    }
    const removed = before.slice(start), added = after.slice(start);
    return { removed, added, firstChangedLine: removed.length || added.length ? start + 1 : Math.max(1, start),
        beforeFinalNewline: previous.endsWith("\n"), afterFinalNewline: content.endsWith("\n"),
        removedLines: removed.length, addedLines: added.length };
}
