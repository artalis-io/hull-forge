// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import { digest } from "./ledger.ts";

export function configInput(directory: string, baseline: string, session: string, overlay: string, input?: string) {
    check(input, "missing_config");
    return { input, scope: { path: "tsconfig.json", session: session || null, directory: digest(directory),
        baseline, overlay, inputDigest: digest(input) } };
}
