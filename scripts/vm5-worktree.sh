#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
# Controlled VM5 self-dogfooding worktree, dedicated index, and boundary checker.
# Never modifies the primary checkout/index, never merges, and never pushes.
set -eu
umask 077

usage() {
    echo "usage:" >&2
    echo "  $0 init <task-id> <base-ref> <writable-path> [writable-path...]" >&2
    echo "  $0 verify <task-id>" >&2
    echo "  $0 cleanup <task-id> [--delete-branch]" >&2
    exit 2
}

valid_id() {
    printf '%s' "$1" | grep -Eq '^[a-z0-9][a-z0-9_-]{2,63}$'
}

repo_root=$(git rev-parse --show-toplevel)
state_base="${FORGE_VM5_ROOT:-$HOME/.cache/forge-vm5}"

test "$#" -ge 2 || usage
cmd="$1"
task_id="$2"
shift 2

valid_id "$task_id" || { echo "invalid task-id: $task_id" >&2; exit 2; }
task_dir="$state_base/$task_id"
wt_dir="$task_dir/worktree"
branch="vm5/$task_id"

case "$cmd" in
  init)
    test "$#" -ge 2 || usage
    base_ref="$1"
    shift
    base_sha=$(git -C "$repo_root" rev-parse --verify "${base_ref}^{commit}")
    test ! -e "$task_dir" || { echo "task directory already exists: $task_dir" >&2; exit 1; }
    git -C "$repo_root" show-ref --verify --quiet "refs/heads/$branch" && {
        echo "branch already exists: $branch" >&2; exit 1;
    }
    mkdir -p "$task_dir"
    : >"$task_dir/writable.list"
    for p in "$@"; do
        case "$p" in
          /*|*..*|*\\*) echo "invalid writable path: $p" >&2; rm -rf "$task_dir"; exit 2 ;;
        esac
        printf '%s\n' "$p" >>"$task_dir/writable.list"
    done
    sort -u "$task_dir/writable.list" -o "$task_dir/writable.list"
    git -C "$repo_root" worktree add -q -b "$branch" "$wt_dir" "$base_sha"
    wt_git_dir=$(git -C "$wt_dir" rev-parse --git-dir)
    cp "$wt_git_dir/index" "$task_dir/index"
    chmod 600 "$task_dir/index"
    printf '%s\n' "$base_sha" >"$task_dir/base.sha"
    printf '%s\n' "$branch" >"$task_dir/branch"
    printf 'task_id=%s\nbase_sha=%s\nbranch=%s\nworktree=%s\nindex_file=%s\nwritable_list=%s\n' \
        "$task_id" "$base_sha" "$branch" "$wt_dir" "$task_dir/index" "$task_dir/writable.list"
    ;;
  verify)
    test "$#" -eq 0 || usage
    test -d "$wt_dir" && test -f "$task_dir/base.sha" && test -f "$task_dir/writable.list" || {
        echo "missing task state: $task_dir" >&2; exit 1;
    }
    base_sha=$(cat "$task_dir/base.sha")
    git -C "$wt_dir" diff --check "$base_sha"
    changed=$(
        {
            git -C "$wt_dir" diff --name-only "$base_sha"
            git -C "$wt_dir" ls-files --others --exclude-standard
        } | sort -u
    )
    if [ -n "$changed" ]; then
        printf '%s\n' "$changed" | while IFS= read -r file; do
            if ! grep -Fxq "$file" "$task_dir/writable.list"; then
                echo "boundary violation: $file is not in writable.list" >&2
                exit 1
            fi
        done
    fi
    commits=$(git -C "$wt_dir" rev-list "${base_sha}..HEAD")
    if [ -n "$commits" ]; then
        printf '%s\n' "$commits" | while IFS= read -r rev; do
            if ! git -C "$wt_dir" log -1 --format='%B' "$rev" | grep -Eq '^Signed-off-by: .+ <.+@.+>$'; then
                echo "provenance violation: commit $rev lacks Signed-off-by trailer" >&2
                exit 1
            fi
        done
    fi
    echo "PASS vm5 boundary and provenance check for $task_id"
    ;;
  cleanup)
    del_branch=0
    if [ "$#" -eq 1 ] && [ "$1" = "--delete-branch" ]; then
        del_branch=1
    elif [ "$#" -ne 0 ]; then
        usage
    fi
    if [ -d "$wt_dir" ]; then
        git -C "$repo_root" worktree remove --force "$wt_dir"
    fi
    if [ "$del_branch" -eq 1 ] && git -C "$repo_root" show-ref --verify --quiet "refs/heads/$branch"; then
        git -C "$repo_root" branch -D "$branch"
    fi
    rm -rf "$task_dir"
    echo "Cleaned up VM5 task $task_id"
    ;;
  *)
    usage
    ;;
esac
