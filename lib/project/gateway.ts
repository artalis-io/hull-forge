// SPDX-License-Identifier: AGPL-3.0-or-later
// Composition for the historical snapshot and delegated profiles.
import { runTurn } from "./client.ts";
import { HerdingSparks } from "../providers/herding.ts";
import type { Open } from "../providers/herding.ts";
import type { InferenceMeter, ReasoningEffort } from "../protocol/types.ts";
import type { Stop } from "../protocol/cancel.ts";
import { projectRuntime } from "./runtime.ts";
import type { RuntimeOptions } from "./runtime.ts";

export type Options = Omit<RuntimeOptions, "provider"> & {
    meter?: InferenceMeter
    reasoningEffort?: ReasoningEffort
    provider?: RuntimeOptions["provider"]
};

export function projectLauncher(host: string, model: string, open: Open, options: Options = {}) {
    const { provider, meter, reasoningEffort, ...settings } = options;
    return projectRuntime(model, { ...settings, provider: provider ?? ((confirmTarget, tools) =>
        new HerdingSparks(host, tools, undefined, open, { meter, confirmTarget, reasoningEffort })) });
}

export async function projectTurn(host: string, model: string, input: Record<string, unknown>,
    writable: string[], stop: Stop, open: Open, options: Options = {}) {
    const start = projectLauncher(host, model, open, options);
    return runTurn(start(input, writable, () => {}), model, stop);
}
