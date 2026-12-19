// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Read } from "../policy/read.ts";
import type { Cancellation } from "../protocol/cancel.ts";

import type { Outcome } from "../tools/contracts.ts";
export type { Outcome } from "../tools/contracts.ts";
export interface Backend {
    readonly id: string
    run(plan: Read, operationId: string, stop: Cancellation): Promise<Outcome>
}

export class MockBackend implements Backend {
    readonly id = "mock";
    starts: string[] = [];
    private perform: Backend["run"];
    constructor(perform: Backend["run"] = async () => ({ ok: true, text: "ok", bytes: 2 })) {
        this.perform = perform;
    }
    run(plan: Read, operationId: string, stop: Cancellation) {
        this.starts.push(operationId);
        return this.perform(plan, operationId, stop);
    }
}
