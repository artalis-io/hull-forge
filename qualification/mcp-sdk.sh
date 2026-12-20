#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
# Optional interoperability check. uv may download the official client and its dependencies.
set -eu
cd "$(dirname "$0")/.."
umask 077
bundle=$(mktemp -d)
trap 'rm -rf "$bundle"' EXIT
cp forge-mcp scripts/forge-mcp.sh "$bundle/"
python3 scripts/import-project.py --prompt "Find projectContext" lib/project > "$bundle/request.json"
python3 scripts/capture-hull.py --snapshot "$bundle/request.json" --manifest --routes --errors --context build > "$bundle/forge-supervision.json"
uv run --isolated --no-project --with mcp==1.30.0 python - "$bundle" <<'PY'
import asyncio
import json
from pathlib import Path
import sys
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


async def check(root):
    params = StdioServerParameters(command="/bin/sh", args=[str(root / "forge-mcp.sh")])
    async with stdio_client(params) as streams:
        async with ClientSession(*streams) as client:
            info = await client.initialize()
            assert info.protocolVersion == "2025-11-25"
            assert {t.name for t in (await client.list_tools()).tools} == {"forge_status", "forge_hull", "forge_plan", "forge_allocate", "forge_context"}
            status = await client.call_tool("forge_status", {})
            assert json.loads(status.content[0].text)["readOnly"]
            manifest = await client.call_tool("forge_hull", {"topic": "manifest"})
            assert json.loads(manifest.content[0].text)["items"][0]["runtime"] == "js"
            result = await client.call_tool("forge_plan", {"task": "projectContext"})
            text = result.content[0].text
            symbol = json.loads(text)["symbols"]["items"][0]
            assert symbol["name"] == "projectContext" and symbol["path"] == "lib/project/context.ts"
            assert any(path == "lib/project/prepare.ts" for path, _ in symbol["possibleCallers"])
            print("PASS Python SDK", info.protocolVersion, "snapshot bytes", (root / "request.json").stat().st_size,
                  "first planning result bytes", len(text.encode()))


asyncio.run(asyncio.wait_for(check(Path(sys.argv[1]).resolve()), 20))
PY
