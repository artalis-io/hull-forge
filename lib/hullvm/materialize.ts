// SPDX-License-Identifier: AGPL-3.0-or-later
import { encoding } from "hull:encoding";
import { check } from "../protocol/fault.ts";
import { canonical, sha } from "./wire.ts";

export type PlatformKind = "mac" | "linux-x86_64" | "linux-aarch64";

export type ClosureFile = Readonly<{
    path: string,
    content: string,
    exec?: boolean
}>;

export type ManifestEntry = Readonly<{
    exec: boolean,
    sha256: string,
    size: number
}>;

export type TreeManifest = Readonly<{
    tree: string,
    files: Readonly<Record<string, ManifestEntry>>,
    totalBytes: number,
    fileCount: number
}>;

export interface TreeStore {
    stat(path: string): { type: string, size: number } | null;
    read(path: string): ArrayBuffer;
    write(path: string, content: string): void;
}

const MAX_FILES = 8192;
const MAX_TOTAL_BYTES = 256 * 1024 * 1024;

export function validClosurePath(path: string): boolean {
    if (typeof path !== "string" || !path.length || path.length > 256) return false;
    if (path.startsWith("/") || /[\\\x00-\x1f\x7f:]/.test(path)) return false;
    return path.split("/").every(seg => seg.length > 0 && seg !== "." && seg !== "..");
}

// Enforce Linux PrivateTmp=yes isolation discovered during KVM qualification:
// systemd hull-vm-runner.service cannot see /tmp or /var/tmp from the host.
export function validateStagingRoot(root: string, platform: PlatformKind): string {
    check(typeof root === "string" && root.startsWith("/") && !root.endsWith("/"), "invalid_staging_root");
    check(!/[\x00-\x1f\x7f\\]/.test(root) && root.split("/").slice(1).every(s => s.length > 0 && s !== "." && s !== ".."),
        "invalid_staging_root");
    if (platform !== "mac") {
        check(root !== "/tmp" && !root.startsWith("/tmp/") &&
            root !== "/var/tmp" && !root.startsWith("/var/tmp/"), "linux_private_tmp_refused");
    }
    return root;
}

// Build a deterministic sorted manifest matching Hull-VM's POST /v1/inputs manifest digest.
// Applies only explicitly authorized overlay substitutions for granted paths.
export function buildManifest(
    baseline: readonly ClosureFile[],
    overlay: Readonly<Record<string, string>> = {},
    writable: readonly string[] = []
): { manifest: TreeManifest, files: ClosureFile[] } {
    check(baseline.length > 0 && baseline.length <= MAX_FILES, "invalid_closure_size");
    const allowedWrite = new Set(writable);
    const byPath = new Map<string, { content: string, exec: boolean }>();

    for (const item of baseline) {
        check(validClosurePath(item.path) && typeof item.content === "string" && !item.content.includes("\0"),
            "invalid_closure_file");
        check(!byPath.has(item.path), "duplicate_closure_path");
        byPath.set(item.path, { content: item.content, exec: Boolean(item.exec) });
    }

    for (const [path, content] of Object.entries(overlay)) {
        check(validClosurePath(path) && typeof content === "string" && !content.includes("\0"), "invalid_overlay_file");
        check(allowedWrite.has(path), "ungranted_overlay_path");
        const existing = byPath.get(path);
        byPath.set(path, { content, exec: existing?.exec ?? false });
    }

    const sortedPaths = Array.from(byPath.keys()).sort();
    check(sortedPaths.length <= MAX_FILES, "invalid_closure_size");
    for (let i = 0; i < sortedPaths.length - 1; i++) {
        check(!sortedPaths[i + 1].startsWith(sortedPaths[i] + "/"), "path_conflict");
    }

    const entries: Record<string, ManifestEntry> = {};
    const files: ClosureFile[] = [];
    let totalBytes = 0;
    for (const p of sortedPaths) {
        const { content, exec } = byPath.get(p)!;
        const size = encoding.utf8.encode(content).length;
        totalBytes += size;
        check(totalBytes <= MAX_TOTAL_BYTES, "closure_too_large");
        entries[p] = { exec, sha256: sha(content), size };
        files.push({ path: p, content, exec });
    }

    const tree = sha(canonical({ files: entries }));
    return {
        manifest: { tree, files: entries, totalBytes, fileCount: sortedPaths.length },
        files
    };
}

// Materialize the authorized closure into a private root outside the checkout
// and independently re-verify every written file before returning the manifest.
export function materializeClosure(
    store: TreeStore,
    root: string,
    platform: PlatformKind,
    baseline: readonly ClosureFile[],
    overlay: Readonly<Record<string, string>> = {},
    writable: readonly string[] = []
): TreeManifest {
    const targetRoot = validateStagingRoot(root, platform);
    const existingRoot = store.stat(targetRoot);
    check(!existingRoot || existingRoot.type !== "symlink", "symlink_refused");
    const { manifest, files } = buildManifest(baseline, overlay, writable);

    for (const file of files) {
        const segments = file.path.split("/");
        let prefix = targetRoot;
        for (let i = 0; i < segments.length; i++) {
            prefix += "/" + segments[i];
            const info = store.stat(prefix);
            check(!info || info.type !== "symlink", "symlink_refused");
        }
        const full = targetRoot + "/" + file.path;
        store.write(full, file.content);
        const stat = store.stat(full);
        const expected = manifest.files[file.path];
        check(stat && stat.type === "file" && stat.size === expected.size, "materialization_mismatch");
        const readBack = encoding.utf8.decode(store.read(full));
        check(readBack !== null && sha(readBack) === expected.sha256, "materialization_digest_mismatch");
    }

    return manifest;
}
