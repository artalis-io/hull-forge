#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Operator-only Git working-tree importer. Never invoked by Forge or a model."""
import argparse
import json
import os
import stat
import subprocess
import sys


def git(*args):
    return subprocess.check_output(["git", "--literal-pathspecs", *args])


def collect(paths):
    base = ["ls-files", "-z", "--exclude-standard"]
    tracked = git(*base, "--cached", "--others", "--", *paths)
    ignored = set(git(*base, "--cached", "--ignored", "--", *paths).split(b"\0"))
    ignored.update(git("ls-files", "-z", "--exclude-per-directory=.forgeignore",
                       "--cached", "--others", "--ignored", "--", *paths).split(b"\0"))
    for raw in sorted(set(tracked.split(b"\0")) - ignored):
        if not raw:
            continue
        path = raw.decode("utf-8")
        parts = path.split("/")
        if (len(path.encode("utf-16-le")) > 512 or any(c in path for c in "\\:")
                or any(ord(c) < 32 or ord(c) == 127 for c in path)
                or any(p.lower() in ("", ".", "..", ".git", ".hull") for p in parts)
                or any(p.lower().startswith(".env") for p in parts)
                or path.lower().endswith((".pem", ".key", ".p12", ".db", ".sqlite", ".sqlite3"))):
            print("Excluded", repr(path), file=sys.stderr)
            continue
        yield path


def read_file(root, path):
    # Open components relative to pinned directories, including the final file.
    fd = os.dup(root)
    try:
        for component in path.split("/")[:-1]:
            child = os.open(component, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
            os.close(fd)
            fd = child
        name = path.split("/")[-1]
        info = os.stat(name, dir_fd=fd, follow_symlinks=False)
        if not stat.S_ISREG(info.st_mode):
            return None
        with os.fdopen(os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd), "rb") as f:
            if not stat.S_ISREG(os.fstat(f.fileno()).st_mode):
                return None
            raw = f.read(32769)
        if b"\0" in raw:
            return None
        if len(raw) > 32768:
            raise ValueError("File exceeds 32 KiB: " + repr(path))
        return raw.decode("utf-8")
    except (FileNotFoundError, NotADirectoryError, UnicodeDecodeError):
        return None
    finally:
        os.close(fd)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prompt", required=True)
    parser.add_argument("--skills", action="store_true", help="advertise skill metadata from the selected files")
    parser.add_argument("--map-tokens", type=int, default=0, help="estimated token cap for the JS/TS symbol map (0–8192)")
    parser.add_argument("--auto", type=int, default=0, choices=range(17))
    parser.add_argument("paths", nargs="+", help="explicit repository-relative files or directories")
    args = parser.parse_args()
    if not 0 <= args.map_tokens <= 8192:
        parser.error("--map-tokens must be between 0 and 8192")
    if git("rev-parse", "--show-prefix").strip():
        parser.error("Run from the Git working tree root.")
    if not args.prompt or len(args.prompt.encode("utf-16-le")) > 16384:
        parser.error("Invalid prompt length.")
    files = []
    total = 0
    root = os.open(".", os.O_DIRECTORY | os.O_RDONLY)
    try:
        for path in collect(args.paths):
            text = read_file(root, path)
            if text is None:
                print("Skipped", repr(path), file=sys.stderr)
                continue
            total += len(text.encode("utf-8"))
            if len(files) >= 256 or total > 262144:
                parser.error("Snapshot exceeds 256 files or 256 KiB. Select fewer paths.")
            files.append(dict(path=path, content=text))
    finally:
        os.close(root)
    if not files:
        parser.error("No text files selected.")
    context = dict(auto=args.auto, skills=args.skills)
    if args.map_tokens:
        context["mapTokens"] = args.map_tokens
    output = json.dumps(dict(files=files, prompt=args.prompt, context=context), ensure_ascii=False)
    if len(output.encode("utf-8")) >= 1048576:
        parser.error("Encoded snapshot exceeds 1 MiB.")
    print(output)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        sys.exit(str(exc))
