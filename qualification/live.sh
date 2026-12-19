#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
# One explicit real inference trial. Read a gateway credential from stdin.
set -eu
cd "$(dirname "$0")/.."
: "${HSCLI_API_HOST:?set a trusted gateway host}"
export HSCLI_API_HOST
scenario=${1:?select one scenario}
case "$scenario" in
    interpret) set -- --tools --approve-read --turn hs-chat 'Read fixtures/read.txt with the read tool. Interpret the TypeScript code. What does total(6) return? Reply with just the integer.' --turn qwen38-flash-fp4l-sm121-tp1 'Using the same code, what does total(8) return? Reply with just the integer.' ;;
    denial) set -- --tools --turn hs-chat 'Call read on fixtures/read.txt once. If refused, output only DENIED. Never guess its contents.' ;;
    sequential) set -- --tools --approve-session-read --turn hs-chat 'Read fixtures/read.txt once. Wait for its result. Then make a second separate call to read the same file to confirm it did not change. Only after both results, reply SAME if identical or DIFFERENT otherwise.' ;;
    context) set -- --max-context 64 --turn hs-chat 'What is two plus two?' ;;
    recover) set -- --turn hs-chat 'Answer only with the number. What is seven plus four?' ;;
    error) set -- --tools --approve-read --turn hs-chat 'Call read once with fixtures/read.txt. If the file cannot be read, answer with just the result of 9 + 3 instead. Otherwise output READ.' ;;
    multiple) set -- --tools --approve-session-read --turn hs-chat 'Use two parallel read tool calls in a single response, both with path fixtures/read.txt. Compare the two results, then output SAME if identical.' ;;
    deadline) set -- --timeout-ms 2400 --max-output 1024 --turn hs-chat 'Write the first 500 integers in English, one per line.' ;;
    short) set -- --max-output 4 --turn hs-chat 'Write out the full multiplication table for the integers 1 through 10.' ;;
    sigint) set -- --max-output 2048 --turn hs-chat 'Write out the first 500 positive integers in English, each on a separate line. Start with one.' ;;
    *) echo 'unknown scenario' >&2; exit 2 ;;
esac
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/fixtures"
if [ "$scenario" != error ]; then
    cp qualification/source.txt "$work/fixtures/read.txt"
fi
cp forge-hs "$work/app"
cd "$work"
case "$(uname -s)" in
    Darwin) /usr/bin/time -l ./app --hs "$@" ;;
    Linux) /usr/bin/time -v ./app --hs "$@" ;;
    *) ./app --hs "$@" ;;
esac
